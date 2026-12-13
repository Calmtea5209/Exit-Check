import { describe, expect, it } from "vitest";
import type { ExitCheck } from "@/domain/types";
import { clean } from "../../../../test/snapshot";
import { explain, look } from "./explain";

const ok = (over: Partial<Extract<ExitCheck, { kind: "ok" }>> = {}): ExitCheck => ({
  kind: "ok",
  usd: 5000,
  entryImpact: 0.098,
  exitImpact: 0.187,
  roundTripIfSettles: 0.267,
  maxSafeUsd: null,
  verdict: "red",
  reasons: [],
  ...over,
});

describe("explain", () => {
  const teneo = clean({ symbol: "TENEO", vol24Usd: 8_400_000, totalReserveUsd: 59_800 });

  it("leads with volume over depth and states both impacts", () => {
    const e = explain(
      ok({ reasons: [{ code: "exit_cost", pct: 26.7 }, { code: "volume_not_depth", turnover: 140 }] }),
      teneo,
    );
    expect(e.headline).toBe("Volume here is not depth.");
    expect(e.sentence).toBe(
      "TENEO traded $8.4M today on a $59.8k pool, 140× its depth. " +
        "A $5,000 buy moves the price 9.8%, and selling it back at today's price costs another 18.7%.",
    );
  });

  it("never calls the loss a round-trip cost", () => {
    const e = explain(ok({ reasons: [{ code: "exit_cost", pct: 26.7 }] }), teneo);
    expect(`${e.headline} ${e.sentence}`).not.toMatch(/round.?trip/i);
  });

  it("has a plain headline when nothing fired", () => {
    const e = explain(ok({ verdict: "green", entryImpact: 0.001, exitImpact: 0.001 }), clean());
    expect(e.headline).toBe("Deep enough for this size.");
  });

  it("separates no route from a failed quote", () => {
    const noRoute: ExitCheck = { kind: "no_route", usd: 5000, reasons: [] };
    const failed: ExitCheck = { kind: "quote_error", usd: 5000, message: "429" };
    expect(explain(noRoute, clean()).headline).toMatch(/No sell route/);
    expect(look(noRoute)).toEqual({ tone: "danger", label: "No sell route" });
    expect(explain(failed, clean()).headline).toBe("Couldn't get a quote right now.");
    expect(look(failed).tone).toBe("neutral");
  });

  it("writes an infinite turnover without a pool size", () => {
    const e = explain(
      ok({ reasons: [{ code: "volume_not_depth", turnover: Infinity }] }),
      clean({ symbol: "X", vol24Usd: 1000, totalReserveUsd: 0 }),
    );
    expect(e.sentence).toMatch(/^X traded \$1k today with no pool depth behind it\./);
  });
});
