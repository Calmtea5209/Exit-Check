import { readFileSync } from "node:fs";
import { Keypair } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { parseMint, type Mint } from "@/domain/types";
import { createCoinGeckoClient } from "./coingecko";

const fixture = (name: string): string =>
  readFileSync(
    new URL(`../../test/fixtures/cg/${name}.json`, import.meta.url),
    "utf8",
  );

const TENEO = parseMint("9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ")!;
const START = Date.UTC(2026, 11, 13, 12);

type Call = { url: string; headers: Record<string, string>; at: number };

// A client on a fake clock: sleep advances time instead of waiting.
function harness(respond: (url: string, callIndex: number) => Response) {
  let t = START;
  const calls: Call[] = [];
  const warnings: string[] = [];
  const client = createCoinGeckoClient({
    apiKey: "test-key",
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
    warn: (m) => warnings.push(m),
    fetch: async (input, init) => {
      const url = String(input);
      calls.push({
        url,
        headers: init?.headers as Record<string, string>,
        at: t,
      });
      return respond(url, calls.length - 1);
    },
  });
  return { client, calls, warnings, advance: (ms: number) => (t += ms) };
}

const json = (body: string, status = 200) =>
  new Response(body, {
    status,
    headers: { "content-type": "application/json" },
  });

describe("rate limiting", () => {
  it("sends 60 requests at once, then one per second", async () => {
    const { client, calls } = harness(() => json(fixture("search-teneo")));
    for (let i = 0; i < 62; i++) await client.searchPools(`q${i}`);
    expect(calls.slice(0, 60).every((c) => c.at === START)).toBe(true);
    expect(calls[60].at - START).toBeCloseTo(1_000);
    expect(calls[61].at - START).toBeCloseTo(2_000);
  });

  it("retries a 429 with growing waits, then succeeds", async () => {
    const { client, calls } = harness((_, i) =>
      i < 2 ? json("{}", 429) : json(fixture("teneo-info")),
    );
    const res = await client.tokenInfo(TENEO);
    expect(res.ok).toBe(true);
    expect(calls).toHaveLength(3);
    const firstWait = calls[1].at - calls[0].at;
    const secondWait = calls[2].at - calls[1].at;
    expect(firstWait).toBeGreaterThanOrEqual(1_000);
    expect(secondWait).toBeGreaterThan(firstWait);
  });

  it("gives up after 3 retries and reports rate_limited", async () => {
    const { client, calls } = harness(() => json("{}", 429));
    const res = await client.tokenInfo(TENEO);
    expect(res).toEqual({
      ok: false,
      error: { kind: "rate_limited", path: expect.any(String) },
    });
    expect(calls).toHaveLength(4);
  });
});

describe("cache", () => {
  it("serves a repeat request for 5 minutes, then refetches", async () => {
    const { client, calls, advance } = harness(() =>
      json(fixture("teneo-info")),
    );
    const first = await client.tokenInfo(TENEO);
    advance(5 * 60_000 - 1);
    const second = await client.tokenInfo(TENEO);
    expect(calls).toHaveLength(1);
    expect(second).toEqual(first);

    advance(2);
    await client.tokenInfo(TENEO);
    expect(calls).toHaveLength(2);
  });

  it("does not cache failures", async () => {
    const { client, calls } = harness((_, i) =>
      i === 0 ? json("{}", 500) : json(fixture("teneo-info")),
    );
    expect((await client.tokenInfo(TENEO)).ok).toBe(false);
    expect((await client.tokenInfo(TENEO)).ok).toBe(true);
    expect(calls).toHaveLength(2);
  });
});

describe("GeckoTerminal fallback", () => {
  it.each([401, 403])(
    "retries a Demo-key %i on the keyless API, without the key",
    async (status) => {
      const { client, calls } = harness((url) =>
        url.startsWith("https://api.coingecko.com")
          ? json("{}", status)
          : json(fixture("teneo-trades")),
      );
      const res = await client.poolTrades(
        "2drKgCaA216TyGHDqRMLQ9cKmw7q8BEUeUTPyKqhZScJ",
      );
      expect(res.ok && res.value).toHaveLength(300);
      expect(calls.map((c) => c.url)).toEqual([
        "https://api.coingecko.com/api/v3/onchain/networks/solana/pools/2drKgCaA216TyGHDqRMLQ9cKmw7q8BEUeUTPyKqhZScJ/trades",
        "https://api.geckoterminal.com/api/v2/networks/solana/pools/2drKgCaA216TyGHDqRMLQ9cKmw7q8BEUeUTPyKqhZScJ/trades",
      ]);
      expect(calls[0].headers["x-cg-demo-api-key"]).toBe("test-key");
      expect(JSON.stringify(calls[1].headers)).not.toContain("test-key");
    },
  );

  it("does not fall back on other errors", async () => {
    const { client, calls } = harness(() => json("{}", 500));
    const res = await client.tokenInfo(TENEO);
    expect(res.ok === false && res.error).toMatchObject({
      kind: "http",
      status: 500,
    });
    expect(calls).toHaveLength(1);
  });
});

describe("errors", () => {
  it("reports a 404 as not_found", async () => {
    const { client } = harness(() => json('{"errors":[]}', 404));
    const res = await client.tokenInfo(TENEO);
    expect(res.ok === false && res.error.kind).toBe("not_found");
  });

  it("reports a body that does not match the schema as parse", async () => {
    const { client } = harness(() => json('{"data":[]}'));
    const res = await client.tokenInfo(TENEO);
    expect(res.ok === false && res.error.kind).toBe("parse");
  });

  it("reports a thrown fetch as network", async () => {
    const client = createCoinGeckoClient({
      apiKey: "test-key",
      fetch: async () => {
        throw new TypeError("fetch failed");
      },
    });
    const res = await client.tokenInfo(TENEO);
    expect(res.ok === false && res.error.kind).toBe("network");
  });
});

describe("daily call counter", () => {
  it("warns once when calls pass 300 in a UTC day", async () => {
    const { client, warnings } = harness(() => json(fixture("search-teneo")));
    for (let i = 0; i < 300; i++) await client.searchPools(`q${i}`);
    expect(warnings).toHaveLength(0);
    for (let i = 300; i < 310; i++) await client.searchPools(`q${i}`);
    expect(warnings).toHaveLength(1);
    expect(client.callsToday()).toBe(310);
  });
});

describe("tokensMulti", () => {
  it("splits mints into batches of at most 30 and joins the results", async () => {
    const mints: Mint[] = Array.from({ length: 31 }, () =>
      parseMint(Keypair.generate().publicKey.toBase58())!,
    );
    const { client, calls } = harness(() => json(fixture("multi")));
    const res = await client.tokensMulti(mints);
    const batchSizes = calls.map(
      (c) => c.url.split("/multi/")[1].split(",").length,
    );
    expect(batchSizes).toEqual([30, 1]);
    // Each fixture response holds 3 tokens.
    expect(res.ok && res.value).toHaveLength(6);
  });
});
