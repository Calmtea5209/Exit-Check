import "server-only";
import { z } from "zod";
import type { Quote } from "@/domain/types";

export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const QUOTE_URL = "https://lite-api.jup.ag/swap/v1/quote";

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

type ClientOptions = {
  fetch?: typeof fetch;
  minSpacingMs?: number;
  backoffMs?: readonly number[];
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createJupiterClient({
  fetch: fetchFn = fetch,
  minSpacingMs = MIN_SPACING_MS,
  backoffMs = BACKOFF_MS,
}: ClientOptions = {}) {
  let nextSlotAt = 0;
  // Holds in-flight promises too, so concurrent identical requests share one call.
  const cache = new Map<string, { at: number; result: Promise<QuoteResult> }>();

  async function takeSlot(): Promise<void> {
    const now = Date.now();
    const at = Math.max(now, nextSlotAt);
    nextSlotAt = at + minSpacingMs;
    if (at > now) await sleep(at - now);
  }

  function evictExpired(): void {
    const now = Date.now();
    for (const [key, entry] of cache) {
      if (now - entry.at >= CACHE_TTL_MS) cache.delete(key);
    }
  }

  async function fetchOnce(url: string): Promise<QuoteResult | "rate_limited"> {
    await takeSlot();
    let res: Response;
    try {
      res = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      return { kind: "quote_error", message: `request failed: ${String(e)}` };
    }
    if (res.status === 429) {
      await res.body?.cancel();
      return "rate_limited";
    }

    const json: unknown = await res.json().catch(() => null);
    if (res.ok) {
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
      };
    }

    const err = errorBody.safeParse(json);
    const code = err.success ? err.data.errorCode : undefined;
    if (res.status === 400 && isNoRouteCode(code)) return { kind: "no_route", code };
    const detail = err.success ? `${code ?? ""} ${err.data.error}`.trim() : "";
    return { kind: "quote_error", message: `HTTP ${res.status} ${detail}`.trim() };
  }

  async function fetchWithBackoff(url: string): Promise<QuoteResult> {
    for (let attempt = 0; ; attempt++) {
      const result = await fetchOnce(url);
      if (result !== "rate_limited") return result;
      if (attempt >= backoffMs.length) {
        return { kind: "quote_error", message: "rate limited (HTTP 429)" };
      }
      await sleep(backoffMs[attempt]);
    }
  }

  return function quote(
    inMint: string,
    outMint: string,
    amountRaw: bigint,
  ): Promise<QuoteResult> {
    const key = `${inMint}:${outMint}:${amountRaw}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.result;

    const params = new URLSearchParams({
      inputMint: inMint,
      outputMint: outMint,
      amount: amountRaw.toString(),
      slippageBps: "50",
    });
    const result = fetchWithBackoff(`${QUOTE_URL}?${params}`);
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

export const quote = createJupiterClient();
