import { describe, expect, it } from "vitest";
import solUsdc from "../../test/fixtures/jup/sol-usdc.json";
import teneoBuy from "../../test/fixtures/jup/teneo-buy.json";
import teneoProbe from "../../test/fixtures/jup/teneo-probe.json";
import teneoSell from "../../test/fixtures/jup/teneo-sell.json";
import {
  entryImpact,
  exitImpact,
  exitImpacts,
  lamportsForUsd,
  midPrice,
  roundTripIfSettles,
  type Leg,
} from "./metrics";

const b = BigInt;
const leg = (inAmount: bigint | number, outAmount: bigint | number): Leg => ({
  inAmount: b(inAmount),
  outAmount: b(outAmount),
});
const fromFixture = (q: { inAmount: string; outAmount: string }) =>
  leg(b(q.inAmount), b(q.outAmount));

// mid: 100 lamports buy 1000 tokens, so a token is worth 0.1 lamport.
const mid = { lamports: b(100), tokens: b(1000) };

describe("midPrice", () => {
  it("is the probe's lamports per token", () => {
    expect(midPrice(leg(100, 1000))).toEqual(mid);
  });

  it.each([
    ["no lamports in", leg(0, 1000)],
    ["no tokens out", leg(100, 0)],
  ])("is null when the probe has %s", (_name, probe) => {
    expect(midPrice(probe)).toBeNull();
  });
});

describe("entryImpact", () => {
  it("is 10% when 1000 lamports buy 9000 tokens worth 900 at mid", () => {
    expect(entryImpact(mid, leg(1000, 9000))).toBeCloseTo(0.1, 12);
  });

  it("is 0 when the buy fills at mid", () => {
    expect(entryImpact(mid, leg(1000, 10_000))).toBe(0);
  });

  it("is 100% when the buy returns no tokens", () => {
    expect(entryImpact(mid, leg(1000, 0))).toBe(1);
  });

  it("is null for a zero-sized buy", () => {
    expect(entryImpact(mid, leg(0, 0))).toBeNull();
  });
});

describe("exitImpact", () => {
  it("is 10% when 9000 tokens worth 900 at mid sell for 810 lamports", () => {
    expect(exitImpact(mid, leg(9000, 810))).toBeCloseTo(0.1, 12);
  });

  it("is null for a zero-sized sell", () => {
    expect(exitImpact(mid, leg(0, 0))).toBeNull();
  });
});

describe("roundTripIfSettles", () => {
  it("compounds the two impacts", () => {
    expect(roundTripIfSettles(0.1, 0.1)).toBeCloseTo(0.19, 12);
  });

  it("is 0 when neither side moves the price", () => {
    expect(roundTripIfSettles(0, 0)).toBe(0);
  });
});

describe("exitImpacts", () => {
  it("returns all three impacts for a real TENEO $1000 round", () => {
    const buy = fromFixture(teneoBuy);
    const sell = fromFixture(teneoSell);
    const impacts = exitImpacts({ probe: fromFixture(teneoProbe), buy, sell });
    expect(impacts).not.toBeNull();
    // Mid cancels out: the combined figure is what came back over what went in.
    const backOverIn = Number(sell.outAmount) / Number(buy.inAmount);
    expect(impacts!.roundTripIfSettles).toBeCloseTo(1 - backOverIn, 9);
    expect(impacts!.entryImpact).toBeGreaterThan(0.01);
    expect(impacts!.exitImpact).toBeGreaterThan(0.01);
  });

  it("stays exact for 1-unit amounts", () => {
    // 3 lamports per token at mid; the buy pays 3 for 1, the sell gets 2 for 1.
    const impacts = exitImpacts({
      probe: leg(3, 1),
      buy: leg(3, 1),
      sell: leg(1, 2),
    });
    expect(impacts!.entryImpact).toBe(0);
    // Ratios carry 12 decimals, truncated: 1 − 0.666666666666.
    expect(impacts!.exitImpact).toBeCloseTo(1 / 3, 11);
  });

  it("stays exact for 18-decimal amounts past 2^53", () => {
    const impacts = exitImpacts({
      probe: leg(b(1e9), b(2) * b(10) ** b(27)),
      buy: leg(b(1e11), b(19) * b(10) ** b(28)),
      sell: leg(b(19) * b(10) ** b(28), b(9_025_000_000) * b(10)),
    });
    expect(impacts!.entryImpact).toBeCloseTo(0.05, 12);
    expect(impacts!.exitImpact).toBeCloseTo(0.05, 12);
  });

  it.each([
    ["the probe returned nothing", { probe: leg(100, 0), buy: leg(1000, 9000), sell: leg(9000, 810) }],
    ["the buy was zero-sized", { probe: leg(100, 1000), buy: leg(0, 0), sell: leg(9000, 810) }],
    ["the sell was zero-sized", { probe: leg(100, 1000), buy: leg(1000, 9000), sell: leg(0, 0) }],
  ])("is null when %s", (_name, legs) => {
    expect(exitImpacts(legs)).toBeNull();
  });
});

describe("lamportsForUsd", () => {
  const sol = fromFixture(solUsdc); // 1 SOL → 58.141 USDC

  it("sizes $10 and $1000 in lamports, rounding down", () => {
    expect(lamportsForUsd(10, sol)).toBe(b(171_995_665));
    expect(lamportsForUsd(1000, sol)).toBe(b(17_199_566_570));
  });

  it("is zero for a sub-micro-dollar amount", () => {
    expect(lamportsForUsd(1e-9, sol)).toBe(b(0));
  });

  it("is null when the SOL leg returned nothing", () => {
    expect(lamportsForUsd(10, leg(1e9, 0))).toBeNull();
  });
});
