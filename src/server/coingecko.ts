import "server-only";
import type { z } from "zod";
import {
  type CgTokenPrice,
  poolsResponse,
  tokenInfoResponse,
  tokensMultiResponse,
  tradesResponse,
} from "@/domain/coingecko-schema";
import type { Mint } from "@/domain/types";
import { serverEnv } from "@/env";

const CG_BASE = "https://api.coingecko.com/api/v3/onchain";
// Keyless, same bodies. Used only for an endpoint the Demo key may not call.
const GT_BASE = "https://api.geckoterminal.com/api/v2";

// Demo plan allows 100/min and 10k/month. Stay well under both.
const CALLS_PER_MINUTE = 60;
const MAX_429_RETRIES = 3;
const BACKOFF_BASE_MS = 1_000;
const CACHE_TTL_MS = 5 * 60_000;
const DAILY_WARN_THRESHOLD = 300;
const MULTI_BATCH = 30;
const TIMEOUT_MS = 10_000;

export type CgError =
  | { kind: "not_found"; path: string }
  | { kind: "rate_limited"; path: string }
  | { kind: "http"; path: string; status: number }
  | { kind: "network"; path: string; message: string }
  | { kind: "parse"; path: string; message: string };

export type CgResult<T> =
  { ok: true; value: T } | { ok: false; error: CgError };

export type CoinGeckoDeps = {
  apiKey: string;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  warn?: (message: string) => void;
};

export function createCoinGeckoClient({
  apiKey,
  fetch: doFetch = globalThis.fetch,
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  warn = console.warn,
}: CoinGeckoDeps) {
  const cache = new Map<string, { expires: number; value: unknown }>();

  // Token bucket. Tokens may go negative: each caller then waits for its
  // share of the debt, so concurrent callers queue instead of bursting.
  let tokens = CALLS_PER_MINUTE;
  let refilledAt = now();
  async function takeToken() {
    const t = now();
    tokens = Math.min(
      CALLS_PER_MINUTE,
      tokens + ((t - refilledAt) * CALLS_PER_MINUTE) / 60_000,
    );
    refilledAt = t;
    tokens -= 1;
    if (tokens < 0) await sleep((-tokens * 60_000) / CALLS_PER_MINUTE);
  }

  let day = "";
  let callsToday = 0;
  function countCall() {
    const today = new Date(now()).toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      callsToday = 0;
    }
    callsToday += 1;
    if (callsToday === DAILY_WARN_THRESHOLD + 1) {
      warn(`CoinGecko: over ${DAILY_WARN_THRESHOLD} calls today (${day} UTC)`);
    }
  }

  async function fetchJson(
    url: string,
    path: string,
    headers: Record<string, string>,
  ): Promise<CgResult<{ status: number; body: unknown }>> {
    for (let attempt = 0; ; attempt++) {
      await takeToken();
      if (url.startsWith(CG_BASE)) countCall();
      let res: Response;
      try {
        res = await doFetch(url, {
          headers: { accept: "application/json", ...headers },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (e) {
        return {
          ok: false,
          error: { kind: "network", path, message: String(e) },
        };
      }
      if (res.status === 429) {
        if (attempt === MAX_429_RETRIES) {
          return { ok: false, error: { kind: "rate_limited", path } };
        }
        await sleep(BACKOFF_BASE_MS * 2 ** attempt);
        continue;
      }
      if (!res.ok)
        return { ok: true, value: { status: res.status, body: null } };
      try {
        return {
          ok: true,
          value: { status: res.status, body: await res.json() },
        };
      } catch (e) {
        return {
          ok: false,
          error: { kind: "parse", path, message: String(e) },
        };
      }
    }
  }

  async function get<S extends z.ZodType>(
    path: string,
    schema: S,
  ): Promise<CgResult<z.output<S>>> {
    const hit = cache.get(path);
    if (hit && hit.expires > now()) {
      return { ok: true, value: hit.value as z.output<S> };
    }

    let res = await fetchJson(CG_BASE + path, path, {
      "x-cg-demo-api-key": apiKey,
    });
    if (res.ok && (res.value.status === 401 || res.value.status === 403)) {
      res = await fetchJson(GT_BASE + path, path, {});
    }
    if (!res.ok) return res;
    const { status, body } = res.value;
    if (status === 404)
      return { ok: false, error: { kind: "not_found", path } };
    if (status >= 400)
      return { ok: false, error: { kind: "http", path, status } };

    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return {
        ok: false,
        error: { kind: "parse", path, message: parsed.error.message },
      };
    }
    cache.set(path, { expires: now() + CACHE_TTL_MS, value: parsed.data });
    return { ok: true, value: parsed.data };
  }

  return {
    tokenInfo: (mint: Mint) =>
      get(`/networks/solana/tokens/${mint}/info`, tokenInfoResponse),

    // First page only: the 20 pools CoinGecko ranks highest by volume and
    // liquidity. Long-tail tokens rarely have more.
    tokenPools: (mint: Mint) =>
      get(`/networks/solana/tokens/${mint}/pools`, poolsResponse),

    tokensMulti: async (mints: Mint[]): Promise<CgResult<CgTokenPrice[]>> => {
      const batches: Mint[][] = [];
      for (let i = 0; i < mints.length; i += MULTI_BATCH) {
        batches.push(mints.slice(i, i + MULTI_BATCH));
      }
      const results = await Promise.all(
        batches.map((batch) =>
          get(
            `/networks/solana/tokens/multi/${batch.join(",")}`,
            tokensMultiResponse,
          ),
        ),
      );
      const value: CgTokenPrice[] = [];
      for (const r of results) {
        if (!r.ok) return r;
        value.push(...r.value);
      }
      return { ok: true, value };
    },

    searchPools: (query: string) =>
      get(
        `/search/pools?query=${encodeURIComponent(query)}&network=solana`,
        poolsResponse,
      ),

    poolTrades: (pool: string) =>
      get(`/networks/solana/pools/${pool}/trades`, tradesResponse),

    callsToday: () => callsToday,
  };
}

export type CoinGeckoClient = ReturnType<typeof createCoinGeckoClient>;

// One client per server process, so the limiter, cache and counter are shared
// by every request.
let client: CoinGeckoClient | undefined;
export function coingecko(): CoinGeckoClient {
  client ??= createCoinGeckoClient({ apiKey: serverEnv().COINGECKO_API_KEY });
  return client;
}
