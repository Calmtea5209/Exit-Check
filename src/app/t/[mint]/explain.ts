import type { ExitCheck, Reason, TokenSnapshot, Verdict } from "@/domain/types";
import { THRESHOLDS } from "@/domain/verdict";
import { count, multiple, oneDecimal, pct, usd, usdCompact } from "@/lib/format";

type Ctx = { snapshot: TokenSnapshot };
type Copy<R extends Reason> = {
  headline: (r: R) => string;
  detail: (r: R, ctx: Ctx) => string | null;
};
type CopyTable = { [C in Reason["code"]]: Copy<Extract<Reason, { code: C }>> };

// Every reason's words. Key order is priority: the first reason present
// writes the headline.
const REASON_COPY: CopyTable = {
  honeypot: {
    headline: () => "CoinGecko flags this token as a honeypot.",
    detail: () => "A honeypot lets you buy and then blocks you from selling.",
  },
  freeze_authority: {
    headline: () => "Your tokens can be frozen.",
    detail: () =>
      "The creator can still freeze token accounts, and a frozen account can't sell.",
  },
  volume_not_depth: {
    headline: () => "Volume here is not depth.",
    detail: (r, { snapshot: s }) =>
      s.totalReserveUsd > 0
        ? `${s.symbol} traded ${usdCompact(s.vol24Usd)} today on a ${usdCompact(s.totalReserveUsd)} pool, ${multiple(r.turnover)} its depth.`
        : `${s.symbol} traded ${usdCompact(s.vol24Usd)} today with no pool depth behind it.`,
  },
  one_sided: {
    headline: () => "Almost nobody is selling.",
    detail: (r) =>
      `${count(r.buyers)} wallets bought in the last 24h and only ${count(r.sellers)} sold. Flow this one-sided can mean sells are failing.`,
  },
  concentrated: {
    headline: () => "A few wallets hold most of it.",
    detail: (r) =>
      `The top 10 holders own ${oneDecimal(r.top10Pct)}% of the supply, over the ${THRESHOLDS.top10Pct}% we flag. If they sell, the price falls.`,
  },
  mint_authority: {
    headline: () => "The supply can still grow.",
    detail: () => "The creator can still mint new tokens and dilute yours.",
  },
  exit_cost: {
    headline: (r) =>
      r.pct > THRESHOLDS.redRoundTrip * 100
        ? "The pool is thin for this size."
        : "This size moves the price.",
    detail: () => null,
  },
};

const PRIORITY = Object.keys(REASON_COPY) as Reason["code"][];

// TypeScript can't correlate a union member with its table row, hence the cast.
function copyOf<R extends Reason>(r: R): Copy<R> {
  return REASON_COPY[r.code] as unknown as Copy<R>;
}

function primary(reasons: Reason[]): Reason | undefined {
  return [...reasons].sort(
    (a, b) => PRIORITY.indexOf(a.code) - PRIORITY.indexOf(b.code),
  )[0];
}

export type Explanation = { headline: string; sentence: string };

export function explain(exit: ExitCheck, snapshot: TokenSnapshot): Explanation {
  if (exit.kind === "quote_error") {
    return {
      headline: "Couldn't get a quote right now.",
      sentence:
        "Jupiter didn't answer, which says nothing about whether you can sell. Try again in a moment.",
    };
  }
  const top = primary(exit.reasons);
  const detail = top ? copyOf(top).detail(top, { snapshot }) : null;
  if (exit.kind === "no_route") {
    return {
      headline: "No sell route — you may not be able to exit.",
      sentence: join("Jupiter found no way to sell this token for SOL right now.", detail),
    };
  }
  const impact =
    `A ${usd(exit.usd)} buy moves the price ${pct(Math.max(0, exit.entryImpact))}, ` +
    `and selling it back at today's price costs another ${pct(Math.max(0, exit.exitImpact))}.`;
  return {
    headline: top ? copyOf(top).headline(top) : "Deep enough for this size.",
    sentence: join(detail, impact),
  };
}

const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(" ");

export type Tone = "danger" | "caution" | "brand" | "neutral";

const VERDICT_LOOK: Record<Verdict, { tone: Tone; label: string }> = {
  red: { tone: "danger", label: "High exit risk" },
  amber: { tone: "caution", label: "Some exit risk" },
  green: { tone: "brand", label: "Exit looks clear" },
};

export function look(exit: ExitCheck): { tone: Tone; label: string } {
  if (exit.kind === "ok") return VERDICT_LOOK[exit.verdict];
  if (exit.kind === "no_route") return { tone: "danger", label: "No sell route" };
  return { tone: "neutral", label: "Not checked" };
}

export const TONE_CLASS: Record<Tone, { pill: string; dot: string; stroke: string; text: string }> = {
  danger: { pill: "bg-danger-soft text-danger", dot: "bg-danger", stroke: "stroke-danger", text: "text-danger" },
  caution: { pill: "bg-caution-soft text-ink", dot: "bg-caution", stroke: "stroke-caution", text: "text-ink" },
  brand: { pill: "bg-brand-soft text-brand", dot: "bg-brand", stroke: "stroke-brand", text: "text-brand" },
  neutral: { pill: "bg-bg text-muted", dot: "bg-muted", stroke: "stroke-line", text: "text-muted" },
};
