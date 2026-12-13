import "server-only";
import { poolPrice, toSnapshot } from "@/domain/snapshot";
import type { Mint, TokenSnapshot } from "@/domain/types";
import { type CgResult, coingecko } from "./coingecko";

// Two CoinGecko calls, each cached for 5 minutes.
export async function getSnapshot(
  mint: Mint,
): Promise<CgResult<TokenSnapshot>> {
  const cg = coingecko();
  const [info, pools] = await Promise.all([
    cg.tokenInfo(mint),
    cg.tokenPools(mint),
  ]);
  if (!info.ok) return info;
  if (!pools.ok) return pools;
  return {
    ok: true,
    value: toSnapshot(
      info.value,
      pools.value,
      poolPrice(pools.value),
      Date.now(),
    ),
  };
}
