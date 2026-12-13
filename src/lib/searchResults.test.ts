import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { poolsResponse } from "@/domain/coingecko-schema";
import { hitsFromPools, sameNameCount } from "./searchResults";

const TENEO = "9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ";
const pools = poolsResponse.parse(
  JSON.parse(readFileSync("test/fixtures/cg/search-teneo.json", "utf8")),
);

describe("hitsFromPools", () => {
  const hits = hitsFromPools(pools);

  it("lists each mint once, deepest first", () => {
    const mints = hits.map((h) => h.mint);
    expect(new Set(mints).size).toBe(mints.length);
    expect(mints.length).toBeLessThan(pools.length);
    expect(hits[0].mint).toBe(TENEO);
    const reserves = hits.map((h) => h.reserveUsd);
    expect(reserves).toEqual([...reserves].sort((a, b) => b - a));
  });

  it("sums a mint's pools and names the deepest pool's dex", () => {
    const multi = hits.find((h) => h.pools > 1);
    expect(multi).toBeDefined();
    expect(multi?.dex).toBe("pumpswap");
  });

  it("prefers CoinGecko's token name when it has one", () => {
    const [top] = hitsFromPools(pools, [
      { mint: hits[0].mint, name: "Teneo Protocol", symbol: "TENEO", decimals: 6, imageUrl: null, priceUsd: null, totalReserveUsd: null },
    ]);
    expect(top.name).toBe("Teneo Protocol");
  });

  it("counts every mint that shares the searched symbol", () => {
    expect(sameNameCount(hits, "teneo")).toBe(hits.length);
    expect(sameNameCount(hits, "nothing")).toBe(0);
  });
});
