import type { CgTokenPrice } from "./coingecko-schema";
import type { Mint, Position } from "./types";

// A position worth less than this share of the token's total pool reserve
// exits at well under 1% impact, so it is not worth a quote.
export const NEGLIGIBLE_RESERVE_SHARE = 0.005;
// Each tokens-multi call prices 30 mints; this keeps a scan to 4 calls.
export const MAX_PRICED_MINTS = 120;

export type Liquidity =
  | "negligible" // value < 0.5% of reserve: exit impact is small, no quote
  | "thin" // big enough against the reserve to need a quote
  | "unpriced"; // CoinGecko has no price or reserve for it

export type Holding = Position & {
  symbol: string | null;
  decimals: number;
  reserveUsd: number | null;
  liquidity: Liquidity;
};

export type HeldToken = { mint: Mint; amountRaw: bigint; decimals: number };

export type Omitted = { nfts: number; overCap: number };

const ZERO = BigInt(0);
const ONE = BigInt(1);

// One entry per mint with a positive balance, NFTs set aside, capped so the
// CoinGecko cost of a scan is bounded.
export function collectHeld(
  accounts: readonly HeldToken[],
): { held: HeldToken[]; omitted: Omitted } {
  const byMint = new Map<Mint, HeldToken>();
  for (const a of accounts) {
    if (a.amountRaw === ZERO) continue;
    const prev = byMint.get(a.mint);
    byMint.set(a.mint, prev ? { ...prev, amountRaw: prev.amountRaw + a.amountRaw } : { ...a });
  }
  const all = [...byMint.values()];
  const fungible = all.filter((h) => !(h.decimals === 0 && h.amountRaw === ONE));
  return {
    held: fungible.slice(0, MAX_PRICED_MINTS),
    omitted: { nfts: all.length - fungible.length, overCap: Math.max(0, fungible.length - MAX_PRICED_MINTS) },
  };
}

// Values each position and sorts by value, largest first, unpriced last.
export function rankHoldings(held: readonly HeldToken[], prices: readonly CgTokenPrice[]): Holding[] {
  const priceOf = new Map(prices.map((p) => [p.mint, p]));
  return held
    .map(({ mint, amountRaw, decimals }): Holding => {
      const p = priceOf.get(mint);
      const valueUsd = p?.priceUsd != null ? (Number(amountRaw) / 10 ** decimals) * p.priceUsd : null;
      const reserveUsd = p?.totalReserveUsd ?? null;
      return {
        mint,
        amountRaw,
        valueUsd,
        exit: null,
        sim: null,
        symbol: p?.symbol ?? null,
        decimals,
        reserveUsd,
        liquidity: liquidityOf(valueUsd, reserveUsd),
      };
    })
    .sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1) || a.mint.localeCompare(b.mint));
}

function liquidityOf(valueUsd: number | null, reserveUsd: number | null): Liquidity {
  if (valueUsd === null || !reserveUsd) return "unpriced";
  return valueUsd < reserveUsd * NEGLIGIBLE_RESERVE_SHARE ? "negligible" : "thin";
}
