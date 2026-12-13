import type { CgPool, CgTokenPrice } from "@/domain/coingecko-schema";
import { type Mint, parseMint } from "@/domain/types";

// Tokens people quote against. A pool with one of these as its base is a
// pool of its quote token.
const QUOTE_ASSETS = new Set([
  "So11111111111111111111111111111111111111112", // SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

export type SearchHit = {
  mint: Mint;
  symbol: string;
  name: string | null;
  image: string | null;
  dex: string; // of the mint's deepest pool
  reserveUsd: number; // summed over every matching pool
  pools: number;
};

// One row per token mint, deepest first. Pools are not tokens: one token can
// have many pools, and many tokens can share a symbol.
export function hitsFromPools(
  pools: CgPool[],
  meta: CgTokenPrice[] = [],
): SearchHit[] {
  const byMint = new Map<Mint, SearchHit>();
  const deepestFirst = [...pools].sort((a, b) => b.reserveUsd - a.reserveUsd);
  for (const pool of deepestFirst) {
    const side = QUOTE_ASSETS.has(pool.baseMint) ? 1 : 0;
    const mint = parseMint(side ? pool.quoteMint : pool.baseMint);
    if (!mint) continue;
    const hit = byMint.get(mint);
    if (!hit) {
      byMint.set(mint, {
        mint,
        symbol: pool.name.split(" / ")[side]?.trim() || "?",
        name: null,
        image: null,
        dex: pool.dex,
        reserveUsd: pool.reserveUsd,
        pools: 1,
      });
      continue;
    }
    hit.reserveUsd += pool.reserveUsd;
    hit.pools += 1;
  }

  const metaByMint = new Map(meta.map((m) => [m.mint, m]));
  return [...byMint.values()]
    .map((hit) => {
      const m = metaByMint.get(hit.mint);
      return m ? { ...hit, symbol: m.symbol, name: m.name, image: m.imageUrl } : hit;
    })
    .sort((a, b) => b.reserveUsd - a.reserveUsd);
}

// How many different mints answer to the query as a symbol or name.
export function sameNameCount(hits: SearchHit[], query: string): number {
  const q = query.trim().toLowerCase();
  return hits.filter(
    (h) => h.symbol.toLowerCase() === q || h.name?.toLowerCase() === q,
  ).length;
}
