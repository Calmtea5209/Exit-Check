import "server-only";
import { exitImpacts, lamportsForUsd, type ExitLegs } from "@/domain/metrics";
import type { ExitCheck, Mint, Quote, TokenSnapshot } from "@/domain/types";
import { judge } from "@/domain/verdict";
import {
  quote as jupiterQuote,
  SOL_MINT,
  USDC_MINT,
  type NoRouteCode,
  type QuoteResult,
} from "./jupiter";

const PROBE_USD = 10;
const PROBE_SHARE = 10; // the probe is at most a tenth of the trade
const ONE_SOL = BigInt(1_000_000_000);
const ZERO = BigInt(0);
const USDC_UNITS = 1e6;

type QuoteFn = (inMint: string, outMint: string, amountRaw: bigint) => Promise<QuoteResult>;

export type ExitQuotes =
  | { kind: "ok"; solUsd: number; legs: { probe: Quote; buy: Quote; sell: Quote } }
  | { kind: "no_route"; leg: keyof ExitLegs; code: NoRouteCode }
  | { kind: "quote_error"; message: string };

// Four quotes: SOL/USD, a probe buy for mid (~$10, or a tenth of a smaller trade), the usd-sized buy, and
// the sell of every token that buy returned. Every token is bought and sold
// for SOL, except SOL itself, which trades against USDC.
export async function quoteExit(
  mint: Mint,
  usd: number,
  quote: QuoteFn = jupiterQuote,
): Promise<ExitQuotes> {
  const sol = await quote(SOL_MINT, USDC_MINT, ONE_SOL);
  if (sol.kind === "no_route") {
    return { kind: "quote_error", message: `SOL→USDC returned ${sol.code}` };
  }
  if (sol.kind === "quote_error") return sol;

  const base = mint === SOL_MINT ? USDC_MINT : SOL_MINT;
  const spend = (amount: number) =>
    base === USDC_MINT ? BigInt(Math.round(amount * USDC_UNITS)) : lamportsForUsd(amount, sol.quote);
  // A probe as large as the trade would move a small pool as much as the
  // trade does, and set mid at a worse price than the pool's.
  const probeIn = spend(Math.min(PROBE_USD, usd / PROBE_SHARE));
  const buyIn = spend(usd);
  if (!probeIn || !buyIn) {
    return { kind: "quote_error", message: `$${usd} rounds to zero` };
  }

  const [probe, buy] = await Promise.all([quote(base, mint, probeIn), quote(base, mint, buyIn)]);
  if (probe.kind !== "ok") return failure("probe", probe);
  if (buy.kind !== "ok") return failure("buy", buy);
  if (buy.quote.outAmount === ZERO) {
    return { kind: "quote_error", message: "buy returned zero tokens" };
  }

  const sell = await quote(mint, base, buy.quote.outAmount);
  if (sell.kind !== "ok") return failure("sell", sell);

  return {
    kind: "ok",
    solUsd: Number(sol.quote.outAmount) / USDC_UNITS, // USDC for exactly one SOL
    legs: { probe: probe.quote, buy: buy.quote, sell: sell.quote },
  };
}

function failure(
  leg: keyof ExitLegs,
  r: Exclude<QuoteResult, { kind: "ok" }>,
): ExitQuotes {
  return r.kind === "no_route" ? { kind: "no_route", leg, code: r.code } : r;
}

export function toExitCheck(
  usd: number,
  quotes: ExitQuotes,
  snapshot: TokenSnapshot | null,
): ExitCheck {
  if (quotes.kind === "quote_error") {
    return { kind: "quote_error", usd, message: quotes.message };
  }
  if (quotes.kind === "no_route") {
    return { kind: "no_route", usd, reasons: judge({ kind: "no_route" }, snapshot).reasons };
  }
  const impacts = exitImpacts(quotes.legs);
  if (!impacts) {
    return { kind: "quote_error", usd, message: "probe quote too small to price the token" };
  }
  const { verdict, reasons } = judge(
    { kind: "ok", roundTripIfSettles: impacts.roundTripIfSettles },
    snapshot,
  );
  return { kind: "ok", usd, ...impacts, maxSafeUsd: null, verdict, reasons };
}

export async function computeExit(
  mint: Mint,
  usd: number,
  snapshot?: TokenSnapshot,
): Promise<ExitCheck> {
  return toExitCheck(usd, await quoteExit(mint, usd), snapshot ?? null);
}
