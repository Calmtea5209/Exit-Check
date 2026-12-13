// Exit metrics, PLAN.md §2. Raw amounts stay bigint; only finished ratios
// become numbers, so 18-decimal tokens and 1-unit amounts both stay exact.

// One swap in raw units of each mint. A Jupiter Quote satisfies this.
export type Leg = { inAmount: bigint; outAmount: bigint };

// lamports per `tokens` raw units of the token. Both are positive.
export type Price = { lamports: bigint; tokens: bigint };

// Legs are in SOL, or in USDC when the token is SOL. The ratios are unit-free.
export type ExitLegs = {
  probe: Leg; // small SOL→token buy (~$10) that defines mid
  buy: Leg; // SOL→token at the user's size
  sell: Leg; // token→SOL of everything `buy` returned, at today's pool state
};

export type Impacts = {
  entryImpact: number;
  exitImpact: number;
  roundTripIfSettles: number;
};

const USDC_UNITS = BigInt(1_000_000);
const RATIO_SCALE = BigInt(1_000_000_000_000);
const ZERO = BigInt(0);

// num / den as a number, with 12 decimal places of bigint precision.
function ratio(num: bigint, den: bigint): number {
  return Number((num * RATIO_SCALE) / den) / Number(RATIO_SCALE);
}

// The zero-impact price. Null when the probe moved nothing.
export function midPrice(probe: Leg): Price | null {
  if (probe.inAmount === ZERO || probe.outAmount === ZERO) return null;
  return { lamports: probe.inAmount, tokens: probe.outAmount };
}

// 1 − (tokens bought × mid) / SOL paid.
export function entryImpact(mid: Price, buy: Leg): number | null {
  if (buy.inAmount === ZERO) return null;
  return 1 - ratio(buy.outAmount * mid.lamports, mid.tokens * buy.inAmount);
}

// 1 − SOL received / (tokens sold × mid).
export function exitImpact(mid: Price, sell: Leg): number | null {
  if (sell.inAmount === ZERO) return null;
  return 1 - ratio(sell.outAmount * mid.tokens, sell.inAmount * mid.lamports);
}

// What the round trip costs only if the price settles back to today's mid
// after the buy. Not the cost of buying and selling at once.
export function roundTripIfSettles(entry: number, exit: number): number {
  return 1 - (1 - entry) * (1 - exit);
}

// Null when any leg is empty, so no impact can be measured.
export function exitImpacts({ probe, buy, sell }: ExitLegs): Impacts | null {
  const mid = midPrice(probe);
  if (!mid) return null;
  const entry = entryImpact(mid, buy);
  const exit = exitImpact(mid, sell);
  if (entry === null || exit === null) return null;
  return {
    entryImpact: entry,
    exitImpact: exit,
    roundTripIfSettles: roundTripIfSettles(entry, exit),
  };
}

// Lamports worth `usd`, priced by a SOL→USDC leg. Null if that leg returned nothing.
export function lamportsForUsd(usd: number, solToUsdc: Leg): bigint | null {
  if (solToUsdc.outAmount === ZERO) return null;
  const usdcRaw = BigInt(Math.round(usd * Number(USDC_UNITS)));
  return (usdcRaw * solToUsdc.inAmount) / solToUsdc.outAmount;
}
