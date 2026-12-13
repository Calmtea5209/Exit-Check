import { describe, expect, it } from "vitest";
import { type Holding, isPricedButUnsellable, summarize } from "./holdings";
import type { Mint, SellSim } from "./types";

const SOL_USD = 140;

const ok = (solOut: number): SellSim => ({
  kind: "ok",
  solOut,
  quotedSolOut: solOut,
  computeUnits: 70_000,
  simulatedAt: 0,
});

function holding(valueUsd: number | null, sim: SellSim | null): Holding {
  return {
    mint: "9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ" as Mint,
    amountRaw: BigInt(1),
    valueUsd,
    exit: null,
    sim,
    symbol: "TENEO",
    imageUrl: null,
    decimals: 6,
    reserveUsd: 60_000,
    liquidity: "thin",
  };
}

// From the 2026-12-13 scan of 5JTAL…XDi: the real TENEO and a look-alike
// CoinGecko values at $5,260.
const realTeneo = holding(5701.93, ok(81.936586796));
const fakeTeneo = holding(5260.38, ok(0.000050169));

describe("isPricedButUnsellable", () => {
  it("flags a look-alike whose sell returns a sliver of its CoinGecko value", () => {
    expect(isPricedButUnsellable(fakeTeneo, SOL_USD)).toBe(true);
    expect(isPricedButUnsellable(realTeneo, SOL_USD)).toBe(false);
  });

  it("flags at under 10% of the CoinGecko value, not at 10%", () => {
    expect(isPricedButUnsellable(holding(1400, ok(0.99)), SOL_USD)).toBe(true);
    expect(isPricedButUnsellable(holding(1400, ok(1)), SOL_USD)).toBe(false);
  });

  it("flags a priced position whose sell reverts", () => {
    const reverted: SellSim = { kind: "reverted", error: "frozen", logsTail: [] };
    expect(isPricedButUnsellable(holding(500, reverted), SOL_USD)).toBe(true);
  });

  it("does not flag what it cannot compare", () => {
    expect(isPricedButUnsellable(holding(5260, { kind: "unavailable", reason: "owner_unfunded" }), SOL_USD)).toBe(false);
    expect(isPricedButUnsellable(holding(5260, null), SOL_USD)).toBe(false);
    expect(isPricedButUnsellable(holding(null, ok(0)), SOL_USD)).toBe(false);
    expect(isPricedButUnsellable(fakeTeneo, null)).toBe(false);
  });
});

describe("summarize", () => {
  it("totals CoinGecko value against what the simulated sells return", () => {
    const s = summarize(
      [realTeneo, fakeTeneo, holding(102, null), holding(null, null), holding(50, { kind: "unavailable", reason: "rpc_error" })],
      SOL_USD,
    );
    expect(s.positions).toBe(5);
    expect(s.valueUsd).toBeCloseTo(5701.93 + 5260.38 + 102 + 50, 6);
    expect(s.simulated).toBe(2);
    expect(s.simulatedValueUsd).toBeCloseTo(5701.93 + 5260.38, 6);
    expect(s.proceeds.sol).toBeCloseTo(81.936636965, 9);
    expect(s.proceeds.usd).toBeCloseTo(81.936636965 * SOL_USD, 6);
    expect(s.unsellable).toBe(1);
    expect(s.unsellableValueUsd).toBeCloseTo(5260.38, 6);
  });

  it("totals proceeds in SOL only when SOL has no price", () => {
    expect(summarize([realTeneo], null).proceeds).toEqual({ sol: 81.936586796, usd: null });
  });
});
