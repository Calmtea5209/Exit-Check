import type { Reason, TokenSnapshot, Verdict } from "./types";

// Every threshold the verdict uses. Fractions unless the name says Pct.
export const THRESHOLDS = {
  redRoundTrip: 0.15, // roundTripIfSettles above this is red
  amberRoundTrip: 0.03, // from this up to redRoundTrip is amber
  turnover: 20, // vol24 / total reserve above this: volume is not depth
  sellerBuyerRatio: 0.05, // sellers / buyers below this: one-sided flow
  top10Pct: 50, // top-10 holders' share above this: concentrated
} as const;

export type ExitSignal =
  | { kind: "ok"; roundTripIfSettles: number }
  | { kind: "no_route" };

type Ctx = { exit: ExitSignal; snapshot: TokenSnapshot | null };

// A rule that fires returns its reason, or `{}` when it has none to give.
type Rule = {
  level: "red" | "amber";
  check: (ctx: Ctx) => { reason?: Reason } | null;
};

const roundTrip = (exit: ExitSignal) =>
  exit.kind === "ok" ? exit.roundTripIfSettles : null;

const exitCost = (rt: number): { reason: Reason } => ({
  reason: { code: "exit_cost", pct: rt * 100 },
});

const T = THRESHOLDS;

const RULES: readonly Rule[] = [
  {
    level: "red",
    check: ({ exit }) => (exit.kind === "no_route" ? {} : null),
  },
  {
    level: "red",
    check: ({ snapshot }) =>
      snapshot?.honeypot === "yes" ? { reason: { code: "honeypot" } } : null,
  },
  {
    level: "red",
    check: ({ exit }) => {
      const rt = roundTrip(exit);
      return rt !== null && rt > T.redRoundTrip ? exitCost(rt) : null;
    },
  },
  {
    level: "amber",
    check: ({ exit }) => {
      const rt = roundTrip(exit);
      return rt !== null && rt >= T.amberRoundTrip && rt <= T.redRoundTrip
        ? exitCost(rt)
        : null;
    },
  },
  {
    level: "amber",
    check: ({ snapshot }) =>
      snapshot?.mintAuthority ? { reason: { code: "mint_authority" } } : null,
  },
  {
    level: "amber",
    check: ({ snapshot }) =>
      snapshot?.freezeAuthority ? { reason: { code: "freeze_authority" } } : null,
  },
  {
    level: "amber",
    check: ({ snapshot }) =>
      snapshot && snapshot.turnover > T.turnover
        ? { reason: { code: "volume_not_depth", turnover: snapshot.turnover } }
        : null,
  },
  {
    level: "amber",
    check: ({ snapshot }) => {
      if (!snapshot) return null;
      const buyers = sum(snapshot.pools.map((p) => p.buyers24));
      const sellers = sum(snapshot.pools.map((p) => p.sellers24));
      // No buyers at all means no flow to call one-sided.
      return buyers > 0 && sellers / buyers < T.sellerBuyerRatio
        ? { reason: { code: "one_sided", buyers, sellers } }
        : null;
    },
  },
  {
    level: "amber",
    check: ({ snapshot }) =>
      snapshot?.top10Pct != null && snapshot.top10Pct > T.top10Pct
        ? { reason: { code: "concentrated", top10Pct: snapshot.top10Pct } }
        : null,
  },
];

const RANK: Record<Verdict, number> = { green: 0, amber: 1, red: 2 };

export function judge(
  exit: ExitSignal,
  snapshot: TokenSnapshot | null,
): { verdict: Verdict; reasons: Reason[] } {
  let verdict: Verdict = "green";
  const reasons: Reason[] = [];
  for (const rule of RULES) {
    const hit = rule.check({ exit, snapshot });
    if (!hit) continue;
    if (RANK[rule.level] > RANK[verdict]) verdict = rule.level;
    if (hit.reason) reasons.push(hit.reason);
  }
  return { verdict, reasons };
}

function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}
