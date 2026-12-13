import type { Mint, PoolStat, TokenSnapshot } from "@/domain/types";

export const pool = (over: Partial<PoolStat> = {}): PoolStat => ({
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

// A token that trips no verdict rule.
export const clean = (over: Partial<TokenSnapshot> = {}): TokenSnapshot => ({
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
  mintAuthority: "revoked",
  freezeAuthority: "revoked",
  top10Pct: 20,
  devHoldingPct: 1,
  gtScore: 80,
  fetchedAt: 0,
  ...over,
});
