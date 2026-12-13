import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { poolsResponse, tokenInfoResponse } from "./coingecko-schema";
import { poolPrice, toSnapshot } from "./snapshot";

type RawPool = {
  attributes: {
    address: string;
    reserve_in_usd: string;
    volume_usd: { h24: string };
    token_price_usd: string;
    transactions: { h24: { buyers: number; sellers: number } };
  };
};

const raw = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../test/fixtures/cg/${name}.json`, import.meta.url),
      "utf8",
    ),
  );

function snapshotOf(
  token: string,
  editInfo?: (attrs: Record<string, unknown>) => void,
) {
  const infoJson = raw(`${token}-info`);
  editInfo?.(infoJson.data.attributes);
  const info = tokenInfoResponse.parse(infoJson);
  const pools = poolsResponse.parse(raw(`${token}-pools`));
  return toSnapshot(info, pools, poolPrice(pools), 1_000);
}

const rawPools = (token: string): RawPool[] => raw(`${token}-pools`).data;
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe.each(["teneo", "jup", "bern"])(
  "toSnapshot on the %s fixture",
  (token) => {
    const snap = snapshotOf(token);
    const pools = rawPools(token);
    const reserve = total(
      pools.map((p) => Number(p.attributes.reserve_in_usd)),
    );
    const vol = total(pools.map((p) => Number(p.attributes.volume_usd.h24)));

    it("sums reserve and 24h volume over every pool", () => {
      expect(snap.pools).toHaveLength(pools.length);
      expect(snap.totalReserveUsd).toBeCloseTo(reserve, 4);
      expect(snap.vol24Usd).toBeCloseTo(vol, 4);
    });

    it("sets turnover to 24h volume over total reserve", () => {
      expect(snap.turnover).toBeCloseTo(vol / reserve, 6);
    });

    it("sorts pools by reserve, largest first", () => {
      const reserves = snap.pools.map((p) => p.reserveUsd);
      expect(reserves).toEqual([...reserves].sort((a, b) => b - a));
    });

    it("keeps every pool's buyers and sellers", () => {
      expect(total(snap.pools.map((p) => p.buyers24))).toBe(
        total(pools.map((p) => p.attributes.transactions.h24.buyers)),
      );
      expect(total(snap.pools.map((p) => p.sellers24))).toBe(
        total(pools.map((p) => p.attributes.transactions.h24.sellers)),
      );
    });

    it("reads the price from the deepest pool", () => {
      const deepest = pools.reduce((a, b) =>
        Number(b.attributes.reserve_in_usd) >
        Number(a.attributes.reserve_in_usd)
          ? b
          : a,
      );
      expect(snap.priceUsd).toBe(Number(deepest.attributes.token_price_usd));
    });
  },
);

describe("toSnapshot on recorded tokens", () => {
  it("shows TENEO as volume without depth and JUP as deep and calm", () => {
    const teneo = snapshotOf("teneo");
    const jup = snapshotOf("jup");
    expect(teneo.pools[0].address).toBe(
      "2drKgCaA216TyGHDqRMLQ9cKmw7q8BEUeUTPyKqhZScJ",
    );
    expect(teneo.turnover).toBeGreaterThan(50);
    expect(jup.turnover).toBeLessThan(5);
    expect(jup.totalReserveUsd).toBeGreaterThan(1_000_000);
  });

  it("parses the top-10 holder share from its percentage string", () => {
    expect(snapshotOf("teneo").top10Pct).toBe(54.3311);
    expect(snapshotOf("jup").top10Pct).toBe(64.7126);
    expect(snapshotOf("bern").top10Pct).toBe(46.061);
  });

  it("maps the recorded risk fields", () => {
    expect(snapshotOf("teneo")).toMatchObject({
      symbol: "TENEO",
      decimals: 6,
      honeypot: "unknown",
      mintAuthority: "revoked",
      freezeAuthority: "revoked",
      devHoldingPct: 0.16,
      fetchedAt: 1_000,
    });
  });
});

describe("toSnapshot risk flags", () => {
  it("treats any authority value other than no or null as set", () => {
    const snap = snapshotOf("teneo", (a) => {
      a.mint_authority = "3CHLscbU5h1jHjJshvNuXoZd8fNtBLk2XpZSrt5kCTry";
      a.freeze_authority = "yes";
    });
    expect(snap.mintAuthority).toBe("active");
    expect(snap.freezeAuthority).toBe("active");
  });

  // CoinGecko sent null for both of PYUSD's authorities, which are live on chain.
  it("treats a null or missing authority as unknown, never revoked", () => {
    const snap = snapshotOf("teneo", (a) => {
      a.mint_authority = null;
      delete a.freeze_authority;
    });
    expect(snap.mintAuthority).toBe("unknown");
    expect(snap.freezeAuthority).toBe("unknown");
  });

  it.each([
    ["yes", "yes"],
    ["no", "no"],
    ["unknown", "unknown"],
    [null, "unknown"],
    ["something new", "unknown"],
  ])("maps is_honeypot %j to %j", (value, expected) => {
    const snap = snapshotOf("teneo", (a) => {
      a.is_honeypot = value;
    });
    expect(snap.honeypot).toBe(expected);
  });

  it("leaves top10Pct null when holders are missing", () => {
    const snap = snapshotOf("teneo", (a) => {
      a.holders = null;
    });
    expect(snap.top10Pct).toBeNull();
  });
});

describe("toSnapshot turnover edges", () => {
  const info = tokenInfoResponse.parse(raw("teneo-info"));
  const [pool] = poolsResponse.parse(raw("teneo-pools"));

  it("is Infinity when there is volume but no reserve", () => {
    const snap = toSnapshot(info, [{ ...pool, reserveUsd: 0 }], null, 0);
    expect(snap.totalReserveUsd).toBe(0);
    expect(snap.turnover).toBe(Infinity);
  });

  it("is 0 for a token with no pools", () => {
    const snap = toSnapshot(info, [], null, 0);
    expect(snap).toMatchObject({
      totalReserveUsd: 0,
      vol24Usd: 0,
      turnover: 0,
    });
    expect(poolPrice([])).toBeNull();
  });
});
