import "server-only";
import { VersionedTransaction } from "@solana/web3.js";
import { z } from "zod";
import type { Quote } from "@/domain/types";

export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const QUOTE_URL = "https://lite-api.jup.ag/swap/v1/quote";
const SWAP_URL = "https://lite-api.jup.ag/swap/v1/swap";

// Measured 2026-12-13 (keyless): the gateway allows 100 requests in any
// rolling 10 s window and answers request 101 with 429. 125 ms spacing caps
// one process at 80 per window, leaving 20% for anything else on the same IP.
const MIN_SPACING_MS = 125;
const CACHE_TTL_MS = 15_000;
const MAX_CACHE_ENTRIES = 1_000;
const TIMEOUT_MS = 8_000;
// The 429 carries no Retry-After, and the window slides, so capacity frees
// up continuously: short exponential waits are enough.
const BACKOFF_MS = [1_000, 2_000, 4_000];

// Codes Jupiter returns, with HTTP 400, when it is sure no swap exists.
// Each was triggered on 2026-12-13: NO_ROUTES_FOUND by amount=0 or a 1-unit
// sell, TOKEN_NOT_TRADABLE by a fresh random pubkey and by a wallet address.
// Any other failure is a quote_error, never a no_route.
export const NO_ROUTE_CODES = ["NO_ROUTES_FOUND", "TOKEN_NOT_TRADABLE"] as const;
export type NoRouteCode = (typeof NO_ROUTE_CODES)[number];

export type QuoteResult =
  | { kind: "ok"; quote: Quote }
  | { kind: "no_route"; code: NoRouteCode }
  | { kind: "quote_error"; message: string };

const rawAmount = z
  .string()
  .regex(/^\d+$/)
  .transform((s) => BigInt(s));

const quoteBody = z.object({
  inAmount: rawAmount,
  outAmount: rawAmount,
  priceImpactPct: z.coerce.number(),
  routePlan: z.array(
    z.object({ swapInfo: z.object({ ammKey: z.string(), label: z.string() }) }),
  ),
});

const errorBody = z.object({
  error: z.string(),
  errorCode: z.string().optional(),
});

type TransportOptions = {
  fetch?: typeof fetch;
  minSpacingMs?: number;
  backoffMs?: readonly number[];
};

type ClientOptions = TransportOptions & {
  // Share one limiter between clients that hit the same gateway.
  transport?: Transport;
};

// A reply with any status but 429, or a failure that produced no reply.
type Reply = { kind: "reply"; status: number; json: unknown } | { kind: "failed"; message: string };
export type Transport = (url: string, init?: RequestInit) => Promise<Reply>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Spacing, timeout and 429 backoff for every call to the Jupiter gateway.
export function createJupiterTransport({
  fetch: fetchFn = fetch,
  minSpacingMs = MIN_SPACING_MS,
  backoffMs = BACKOFF_MS,
}: TransportOptions = {}): Transport {
  let nextSlotAt = 0;

  async function takeSlot(): Promise<void> {
    const now = Date.now();
    const at = Math.max(now, nextSlotAt);
    nextSlotAt = at + minSpacingMs;
    if (at > now) await sleep(at - now);
  }

  return async function send(url, init) {
    for (let attempt = 0; ; attempt++) {
      await takeSlot();
      let res: Response;
      try {
        res = await fetchFn(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
      } catch (e) {
        return { kind: "failed", message: `request failed: ${String(e)}` };
      }
      if (res.status !== 429) {
        return { kind: "reply", status: res.status, json: await res.json().catch(() => null) };
      }
      await res.body?.cancel();
      if (attempt >= backoffMs.length) return { kind: "failed", message: "rate limited (HTTP 429)" };
      await sleep(backoffMs[attempt]);
    }
  };
}

// The quote, plus the response body exactly as Jupiter sent it, which the
// swap endpoint wants back verbatim.
type QuoteReply =
  | { kind: "ok"; quote: Quote; body: Record<string, unknown> }
  | Exclude<QuoteResult, { kind: "ok" }>;

function readQuoteReply(reply: Reply): QuoteReply {
  if (reply.kind === "failed") return { kind: "quote_error", message: reply.message };
  const { status, json } = reply;
  if (status >= 200 && status < 300) {
    const parsed = quoteBody.safeParse(json);
    if (!parsed.success) {
      return { kind: "quote_error", message: "unexpected quote response shape" };
    }
    const { inAmount, outAmount, priceImpactPct, routePlan } = parsed.data;
    return {
      kind: "ok",
      quote: {
        inAmount,
        outAmount,
        priceImpactPct,
        route: routePlan.map((leg) => leg.swapInfo.label),
      },
      body: json as Record<string, unknown>,
    };
  }

  const err = errorBody.safeParse(json);
  const code = err.success ? err.data.errorCode : undefined;
  if (status === 400 && isNoRouteCode(code)) return { kind: "no_route", code };
  const detail = err.success ? `${code ?? ""} ${err.data.error}`.trim() : "";
  return { kind: "quote_error", message: `HTTP ${status} ${detail}`.trim() };
}

const quoteUrl = (inMint: string, outMint: string, amountRaw: bigint, slippageBps: number) =>
  `${QUOTE_URL}?${new URLSearchParams({
    inputMint: inMint,
    outputMint: outMint,
    amount: amountRaw.toString(),
    slippageBps: String(slippageBps),
  })}`;

export function createJupiterClient({ transport, ...options }: ClientOptions = {}) {
  const send = transport ?? createJupiterTransport(options);
  // Holds in-flight promises too, so concurrent identical requests share one call.
  const cache = new Map<string, { at: number; result: Promise<QuoteResult> }>();

  function evictExpired(): void {
    const now = Date.now();
    for (const [key, entry] of cache) {
      if (now - entry.at >= CACHE_TTL_MS) cache.delete(key);
    }
  }

  async function fetchQuote(url: string): Promise<QuoteResult> {
    const r = readQuoteReply(await send(url));
    return r.kind === "ok" ? { kind: "ok", quote: r.quote } : r;
  }

  return function quote(
    inMint: string,
    outMint: string,
    amountRaw: bigint,
  ): Promise<QuoteResult> {
    const key = `${inMint}:${outMint}:${amountRaw}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.result;

    const result = fetchQuote(quoteUrl(inMint, outMint, amountRaw, 50));
    if (cache.size >= MAX_CACHE_ENTRIES) evictExpired();
    cache.set(key, { at: Date.now(), result });
    // A failure says nothing about the market, so the next caller retries.
    void result.then((r) => {
      if (r.kind === "quote_error" && cache.get(key)?.result === result) cache.delete(key);
    });
    return result;
  };
}

function isNoRouteCode(code: string | undefined): code is NoRouteCode {
  return (NO_ROUTE_CODES as readonly (string | undefined)[]).includes(code);
}

// A quote meant to become a transaction. `body` is Jupiter's own quote
// response, which the swap endpoint must receive unchanged.
export type SwapQuote = { quote: Quote; body: Record<string, unknown> };

export type SwapQuoteResult =
  | { kind: "ok"; swapQuote: SwapQuote }
  | Exclude<QuoteResult, { kind: "ok" }>;

export type SwapTxResult =
  | { kind: "ok"; txBase64: string }
  | { kind: "quote_error"; message: string };

const swapBody = z.object({ swapTransaction: z.string().min(1) });

export function createSwapClient(send: Transport) {
  return {
    // Uncached: a simulation wants the pool as it is now.
    async quoteForSwap(
      inMint: string,
      outMint: string,
      amountRaw: bigint,
      slippageBps: number,
    ): Promise<SwapQuoteResult> {
      const r = readQuoteReply(await send(quoteUrl(inMint, outMint, amountRaw, slippageBps)));
      return r.kind === "ok" ? { kind: "ok", swapQuote: { quote: r.quote, body: r.body } } : r;
    },

    // An unsigned transaction in which `owner` swaps and pays the fee.
    async buildSwapFor(owner: string, { body }: SwapQuote): Promise<SwapTxResult> {
      const reply = await send(SWAP_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          quoteResponse: body,
          userPublicKey: owner,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
        }),
      });
      if (reply.kind === "failed") return { kind: "quote_error", message: reply.message };
      const parsed = swapBody.safeParse(reply.json);
      if (reply.status >= 200 && reply.status < 300 && parsed.success) {
        const txBase64 = parsed.data.swapTransaction;
        // A simulation reads the owner's balance at the fee payer's index.
        if (feePayerOf(txBase64) !== owner) {
          return { kind: "quote_error", message: "swap transaction is not paid by the owner" };
        }
        return { kind: "ok", txBase64 };
      }
      const err = errorBody.safeParse(reply.json);
      const detail = err.success ? ` ${err.data.error}` : "";
      return { kind: "quote_error", message: `swap build HTTP ${reply.status}${detail}` };
    },
  };
}

function feePayerOf(txBase64: string): string | null {
  try {
    return VersionedTransaction.deserialize(Buffer.from(txBase64, "base64"))
      .message.staticAccountKeys[0].toBase58();
  } catch {
    return null;
  }
}

export type SwapClient = ReturnType<typeof createSwapClient>;

// Quotes and swap builds share the gateway's per-IP budget, so they share one limiter.
const transport = createJupiterTransport();
export const quote = createJupiterClient({ transport });
export const { quoteForSwap, buildSwapFor } = createSwapClient(transport);
