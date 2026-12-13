import { describe, expect, it } from "vitest";
import type { Mint, PoolStat, TokenSnapshot } from "./types";
import { judge, type ExitSignal } from "./verdict";

const pool = (over: Partial<PoolStat> = {}): PoolStat => ({
  address: "pool",
  dex: "raydium",
  reserveUsd: 1_000_000,
  vol24Usd: 500_000,
  buys24: 500,
  sells24: 450,
  buyers24: 200,
  sellers24: 180,
  ...over,
});

// A token that trips no rule.
const clean = (over: Partial<TokenSnapshot> = {}): TokenSnapshot => ({
  mint: "So11111111111111111111111111111111111111112" as Mint,
  symbol: "CLEAN",
  name: "Clean",
  decimals: 6,
  priceUsd: 1,
  pools: [pool()],
  totalReserveUsd: 1_000_000,
  vol24Usd: 500_000,
  turnover: 0.5,
  honeypot: "no",
  mintAuthority: false,
  freezeAuthority: false,
  top10Pct: 20,
  devHoldingPct: 1,
  gtScore: 80,
  fetchedAt: 0,
  ...over,
});

const ok = (roundTripIfSettles: number): ExitSignal => ({ kind: "ok", roundTripIfSettles });
const cheap = ok(0.01);

describe("judge", () => {
  it("is green with no reasons for a clean token and a cheap exit", () => {
    expect(judge(cheap, clean())).toEqual({ verdict: "green", reasons: [] });
  });

  describe("red rows", () => {
    it("no route", () => {
      expect(judge({ kind: "no_route" }, clean())).toEqual({ verdict: "red", reasons: [] });
    });

    it("honeypot yes", () => {
      expect(judge(cheap, clean({ honeypot: "yes" }))).toEqual({
        verdict: "red",
        reasons: [{ code: "honeypot" }],
      });
    });

    it("round trip above 15%", () => {
      expect(judge(ok(0.2), clean())).toEqual({
        verdict: "red",
        reasons: [{ code: "exit_cost", pct: 20 }],
      });
    });
  });

  describe("amber rows", () => {
    it.each([
      ["round trip of 10%", ok(0.1), clean(), { code: "exit_cost", pct: 10 }],
      ["mint authority", cheap, clean({ mintAuthority: true }), { code: "mint_authority" }],
      ["freeze authority", cheap, clean({ freezeAuthority: true }), { code: "freeze_authority" }],
      ["turnover above 20", cheap, clean({ turnover: 133 }), { code: "volume_not_depth", turnover: 133 }],
      [
        "sellers under 5% of buyers",
        cheap,
        clean({ pools: [pool({ buyers24: 100, sellers24: 4 })] }),
        { code: "one_sided", buyers: 100, sellers: 4 },
      ],
      ["top 10 above 50%", cheap, clean({ top10Pct: 72 }), { code: "concentrated", top10Pct: 72 }],
    ] as const)("%s", (_name, exit, snapshot, reason) => {
      expect(judge(exit, snapshot)).toEqual({ verdict: "amber", reasons: [reason] });
    });
  });

  describe("thresholds", () => {
    it.each([
      [0.0299, "green"],
      [0.03, "amber"],
      [0.15, "amber"],
      [0.1501, "red"],
    ] as const)("round trip %s is %s", (rt, verdict) => {
      expect(judge(ok(rt), clean()).verdict).toBe(verdict);
    });

    it.each([
      ["turnover of exactly 20", clean({ turnover: 20 })],
      ["sellers at exactly 5% of buyers", clean({ pools: [pool({ buyers24: 100, sellers24: 5 })] })],
      ["no buyers at all", clean({ pools: [pool({ buyers24: 0, sellers24: 0 })] })],
      ["top 10 at exactly 50%", clean({ top10Pct: 50 })],
      ["unknown top 10", clean({ top10Pct: null })],
      ["honeypot unknown", clean({ honeypot: "unknown" })],
    ])("%s stays green", (_name, snapshot) => {
      expect(judge(cheap, snapshot)).toEqual({ verdict: "green", reasons: [] });
    });

    it("sums buyers and sellers across pools", () => {
      const pools = [
        pool({ buyers24: 60, sellers24: 1 }),
        pool({ buyers24: 40, sellers24: 9 }),
      ];
      // 10 sellers / 100 buyers is 10%: not one-sided, though one pool alone is.
      expect(judge(cheap, clean({ pools })).verdict).toBe("green");
    });
  });

  it("lets red outrank amber and keeps every reason", () => {
    const snapshot = clean({ honeypot: "yes", mintAuthority: true, turnover: 133 });
    expect(judge(ok(0.27), snapshot)).toEqual({
      verdict: "red",
      reasons: [
        { code: "honeypot" },
        { code: "exit_cost", pct: 27 },
        { code: "mint_authority" },
        { code: "volume_not_depth", turnover: 133 },
      ],
    });
  });

  describe("without a snapshot", () => {
    it.each([
      [cheap, "green"],
      [ok(0.1), "amber"],
      [ok(0.2), "red"],
      [{ kind: "no_route" } as const, "red"],
    ] as const)("judges %o from the exit alone as %s", (exit, verdict) => {
      expect(judge(exit, null).verdict).toBe(verdict);
    });
  });
});
