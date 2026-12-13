import { describe, expect, it, vi } from "vitest";
import noRoutesFound from "../../test/fixtures/jup/no-routes-found.json";
import rateLimited from "../../test/fixtures/jup/rate-limited.json";
import teneoSell from "../../test/fixtures/jup/teneo-sell.json";
import tokenNotTradable from "../../test/fixtures/jup/token-not-tradable.json";
import { createJupiterClient, SOL_MINT } from "./jupiter";

const TENEO = "9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ";

type Reply = { status: number; body: unknown } | Error;

// A fetch that plays the replies in order, repeating the last one.
function fakeFetch(...replies: Reply[]) {
  let i = 0;
  return vi.fn(async (): Promise<Response> => {
    const reply = replies[Math.min(i++, replies.length - 1)];
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  });
}

function client(...replies: Reply[]) {
  const fetch = fakeFetch(...replies);
  const quote = createJupiterClient({ fetch, minSpacingMs: 0, backoffMs: [0, 0] });
  return { fetch, quote };
}

const quoteOf = ({ quote }: ReturnType<typeof client>) =>
  quote(TENEO, SOL_MINT, BigInt(teneoSell.inAmount));

describe("quote", () => {
  it("parses a real quote into raw bigint amounts and route labels", async () => {
    expect(await quoteOf(client({ status: 200, body: teneoSell }))).toEqual({
      kind: "ok",
      quote: {
        inAmount: BigInt("322270815552762"),
        outAmount: BigInt("15998916958"),
        priceImpactPct: 0,
        route: ["Pump.fun Amm"],
      },
    });
  });

  it.each([
    ["NO_ROUTES_FOUND", noRoutesFound],
    ["TOKEN_NOT_TRADABLE", tokenNotTradable],
  ])("reads Jupiter's %s as no_route", async (code, body) => {
    expect(await quoteOf(client({ status: 400, body }))).toEqual({ kind: "no_route", code });
  });

  it("reads a 429 that outlasts the backoff as quote_error, never no_route", async () => {
    const c = client({ status: 429, body: rateLimited });
    const result = await quoteOf(c);
    expect(result.kind).toBe("quote_error");
    expect(c.fetch).toHaveBeenCalledTimes(3);
  });

  it("recovers when a 429 clears during backoff", async () => {
    const c = client(
      { status: 429, body: rateLimited },
      { status: 200, body: teneoSell },
    );
    expect((await quoteOf(c)).kind).toBe("ok");
  });

  it.each<[string, Reply]>([
    ["a 500", { status: 500, body: { error: "Internal error" } }],
    ["a 503 with an HTML body", { status: 503, body: "<html>" }],
    ["a network failure", new TypeError("fetch failed")],
    ["a timeout", new DOMException("timed out", "TimeoutError")],
    ["a 400 with another code", { status: 400, body: { error: "Input and output mints are not allowed to be equal", errorCode: "CIRCULAR_ARBITRAGE_IS_DISABLED" } }],
    ["a 400 without a code", { status: 400, body: { error: "Missing query parameter amount" } }],
    ["a 200 with an unexpected shape", { status: 200, body: { outAmount: 5 } }],
  ])("reads %s as quote_error", async (_name, reply) => {
    expect((await quoteOf(client(reply))).kind).toBe("quote_error");
  });

  it("serves a repeat request from cache", async () => {
    const c = client({ status: 200, body: teneoSell });
    await quoteOf(c);
    await quoteOf(c);
    expect(c.fetch).toHaveBeenCalledTimes(1);
  });

  it("caches no_route, since it describes the market", async () => {
    const c = client({ status: 400, body: noRoutesFound });
    await quoteOf(c);
    await quoteOf(c);
    expect(c.fetch).toHaveBeenCalledTimes(1);
  });

  it("does not cache a quote_error", async () => {
    const c = client({ status: 500, body: {} }, { status: 200, body: teneoSell });
    expect((await quoteOf(c)).kind).toBe("quote_error");
    expect((await quoteOf(c)).kind).toBe("ok");
  });

  it("spaces requests by the limiter interval", async () => {
    const sentAt: number[] = [];
    const fetch = vi.fn(async () => {
      sentAt.push(Date.now());
      return new Response(JSON.stringify(teneoSell), { status: 200 });
    });
    // Fake timers make the clock deterministic; real timers drift by a
    // millisecond under load and made this test flaky.
    vi.useFakeTimers();
    try {
      const quote = createJupiterClient({ fetch, minSpacingMs: 40 });
      const all = Promise.all([1, 2, 3].map((n) => quote(TENEO, SOL_MINT, BigInt(n))));
      await vi.runAllTimersAsync();
      await all;
    } finally {
      vi.useRealTimers();
    }
    expect(sentAt).toHaveLength(3);
    for (let i = 1; i < sentAt.length; i++) {
      expect(sentAt[i] - sentAt[i - 1]).toBeGreaterThanOrEqual(40);
    }
  });
});
