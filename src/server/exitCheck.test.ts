import { describe, expect, it } from "vitest";
import noRoutesFound from "../../test/fixtures/jup/no-routes-found.json";
import rateLimited from "../../test/fixtures/jup/rate-limited.json";
import solUsdc from "../../test/fixtures/jup/sol-usdc.json";
import teneoBuy from "../../test/fixtures/jup/teneo-buy.json";
import teneoProbe from "../../test/fixtures/jup/teneo-probe.json";
import teneoSell from "../../test/fixtures/jup/teneo-sell.json";
import type { Mint, TokenSnapshot } from "@/domain/types";
import { quoteExit, toExitCheck } from "./exitCheck";
import { createJupiterClient, type QuoteResult, SOL_MINT } from "./jupiter";
import { clean } from "../../test/snapshot";

const TENEO = "9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ" as Mint;
const RECORDED = [solUsdc, teneoProbe, teneoBuy, teneoSell];

type Leg = "probe" | "buy" | "sell";
const LEG_FIXTURE: Record<Leg, (typeof RECORDED)[number]> = {
  probe: teneoProbe,
  buy: teneoBuy,
  sell: teneoSell,
};

// Jupiter as recorded on 2026-12-13 ($10 and $1000 at 58.141 USDC/SOL),
// except that one leg may be replaced by a failure reply.
function recordedJupiter(fail?: { leg: Leg; status: number; body: unknown }) {
  const failing = fail && LEG_FIXTURE[fail.leg];
  return createJupiterClient({
    minSpacingMs: 0,
    backoffMs: [0, 0],
    fetch: async (input) => {
      const q = new URL(String(input)).searchParams;
      const match = (f: (typeof RECORDED)[number]) =>
        f.inputMint === q.get("inputMint") &&
        f.outputMint === q.get("outputMint") &&
        f.inAmount === q.get("amount");
      if (failing && match(failing)) {
        return new Response(JSON.stringify(fail.body), { status: fail.status });
      }
      const recorded = RECORDED.find(match);
      if (!recorded) throw new Error(`unrecorded quote ${q}`);
      return new Response(JSON.stringify(recorded), { status: 200 });
    },
  });
}

const checkTeneo = async (jupiter: ReturnType<typeof recordedJupiter>, snapshot: TokenSnapshot | null = null) =>
  toExitCheck(1000, await quoteExit(TENEO, 1000, jupiter), snapshot);

describe("exit check from Jupiter quotes", () => {
  it("prices a $1000 TENEO round from probe, buy and the sell of what was bought", async () => {
    const check = await checkTeneo(recordedJupiter());
    expect(check).toMatchObject({ kind: "ok", usd: 1000, verdict: "amber", maxSafeUsd: null });
    if (check.kind !== "ok") return;
    expect(check.entryImpact).toBeGreaterThan(0.02);
    expect(check.exitImpact).toBeGreaterThan(0.02);
    // The round trip is exactly what the sell returned over what the buy cost.
    const backOverIn = Number(teneoSell.outAmount) / Number(teneoBuy.inAmount);
    expect(check.roundTripIfSettles).toBeCloseTo(1 - backOverIn, 9);
    expect(check.reasons).toEqual([{ code: "exit_cost", pct: check.roundTripIfSettles * 100 }]);
  });

  it("is no_route when the token can be bought but not sold", async () => {
    const jupiter = recordedJupiter({ leg: "sell", status: 400, body: noRoutesFound });
    expect(await checkTeneo(jupiter)).toEqual({ kind: "no_route", usd: 1000, reasons: [] });
  });

  it("keeps snapshot reasons on a no_route", async () => {
    const jupiter = recordedJupiter({ leg: "buy", status: 400, body: noRoutesFound });
    expect(await checkTeneo(jupiter, clean({ honeypot: "yes" }))).toEqual({
      kind: "no_route",
      usd: 1000,
      reasons: [{ code: "honeypot" }],
    });
  });

  it.each<Leg>(["probe", "buy", "sell"])(
    "is quote_error, not no_route, when the %s leg stays rate limited",
    async (leg) => {
      const jupiter = recordedJupiter({ leg, status: 429, body: rateLimited });
      expect((await checkTeneo(jupiter)).kind).toBe("quote_error");
    },
  );

  it("prices SOL itself against USDC, since Jupiter refuses a SOL→SOL swap", async () => {
    const asked: string[] = [];
    // A deep market at $58 a SOL, losing 0.05% on each swap.
    const quote = async (inMint: string, outMint: string, amountRaw: bigint): Promise<QuoteResult> => {
      asked.push(`${inMint === SOL_MINT ? "SOL" : "USDC"}→${outMint === SOL_MINT ? "SOL" : "USDC"}`);
      if (inMint === outMint) return { kind: "quote_error", message: "CIRCULAR_ARBITRAGE_IS_DISABLED" };
      const out = inMint === SOL_MINT ? (amountRaw * BigInt(58)) / BigInt(1000) : (amountRaw * BigInt(1000)) / BigInt(58);
      return { kind: "ok", quote: { inAmount: amountRaw, outAmount: (out * BigInt(9995)) / BigInt(10000), priceImpactPct: 0, route: [] } };
    };
    const check = toExitCheck(10_000, await quoteExit(SOL_MINT as Mint, 10_000, quote), null);
    expect(asked).toEqual(["SOL→USDC", "USDC→SOL", "USDC→SOL", "SOL→USDC"]);
    expect(check).toMatchObject({ kind: "ok", verdict: "green" });
    if (check.kind === "ok") expect(check.exitImpact).toBeLessThan(0.001);
  });

  it("keeps the probe well below a trade smaller than $10, so it doesn't set a worse mid", async () => {
    const buys: bigint[] = []; // SOL spent on TENEO: the probe, then the buy
    const quote = async (inMint: string, outMint: string, amountRaw: bigint): Promise<QuoteResult> => {
      if (outMint === TENEO) buys.push(amountRaw);
      return { kind: "ok", quote: { inAmount: amountRaw, outAmount: amountRaw, priceImpactPct: 0, route: [] } };
    };
    await quoteExit(TENEO, 2, quote);
    const [probe, buy] = buys;
    expect(probe * BigInt(5) <= buy).toBe(true);
  });
});
