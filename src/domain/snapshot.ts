import type { CgPool, CgTokenInfo } from "./coingecko-schema";
import type { Authority, PoolStat, TokenSnapshot } from "./types";

// Price of the token in its deepest pool that quotes one. Saves a
// tokens-multi call when the pools are already fetched.
export function poolPrice(pools: CgPool[]): number | null {
  const priced = pools.filter((p) => p.tokenPriceUsd !== null);
  if (priced.length === 0) return null;
  return priced.reduce((a, b) => (b.reserveUsd > a.reserveUsd ? b : a))
    .tokenPriceUsd;
}

export function toSnapshot(
  info: CgTokenInfo,
  pools: CgPool[],
  priceUsd: number | null,
  fetchedAt: number,
): TokenSnapshot {
  const stats: PoolStat[] = pools
    .map((p) => ({
      address: p.address,
      dex: p.dex,
      reserveUsd: p.reserveUsd,
      vol24Usd: p.vol24Usd,
      buys24: p.buys24,
      sells24: p.sells24,
      buyers24: p.buyers24,
      sellers24: p.sellers24,
    }))
    .sort((a, b) => b.reserveUsd - a.reserveUsd);
  const totalReserveUsd = sum(stats.map((p) => p.reserveUsd));
  const vol24Usd = sum(stats.map((p) => p.vol24Usd));

  return {
    mint: info.mint,
    symbol: info.symbol,
    name: info.name,
    image: info.imageUrl ?? undefined,
    decimals: info.decimals,
    priceUsd,
    pools: stats,
    totalReserveUsd,
    vol24Usd,
    turnover: turnover(vol24Usd, totalReserveUsd),
    honeypot: honeypot(info.isHoneypot),
    mintAuthority: authority(info.mintAuthority),
    freezeAuthority: authority(info.freezeAuthority),
    top10Pct: info.top10Pct,
    devHoldingPct: info.devHoldingPct,
    gtScore: info.gtScore,
    fetchedAt,
  };
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

// Volume with no depth behind it is unbounded turnover. No volume and no
// depth is a dead token, not a churning one.
function turnover(vol24Usd: number, reserveUsd: number): number {
  if (reserveUsd > 0) return vol24Usd / reserveUsd;
  return vol24Usd > 0 ? Infinity : 0;
}

// Anything CoinGecko has not marked yes or no stays unknown, never safe.
function honeypot(raw: string | null): TokenSnapshot["honeypot"] {
  return raw === "yes" || raw === "no" ? raw : "unknown";
}

// CoinGecko sends "no" when the authority is revoked, else the authority.
// It also sends null for mints whose authority is live on chain (PYUSD, on
// 2026-12-13), so null is unknown, not revoked.
function authority(raw: string | null): Authority {
  if (raw === null) return "unknown";
  return raw === "no" ? "revoked" : "active";
}
