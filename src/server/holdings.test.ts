import { PublicKey } from "@solana/web3.js";
import { describe, expect, it, vi } from "vitest";
import type { CgTokenPrice } from "@/domain/coingecko-schema";
import { MAX_PRICED_MINTS } from "@/domain/holdings";
import type { Mint } from "@/domain/types";
import { createHoldingsScanner, type HoldingsDeps } from "./holdings";
import type { TokenAccount } from "./rpc";
import { TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "@/domain/address";

const OWNER = "5JTAL2eenHvPTCjS2FXkWTTCj1PZw3rViZrqeiFD3XDi";
const WSOL = "So11111111111111111111111111111111111111112";

// Distinct valid mints: fresh base58 keys keyed by a readable name.
const MINTS = {
  deep: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  thin: "9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ",
  edge: "CKfatsPMUf8SkiURsDXs7eK6GWb4Jsd6UDbs7twMCWxo",
  unpriced: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  t22: "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
  nft: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  wsol: WSOL,
} as const;

const account = (mint: string, amountRaw: bigint, decimals = 6, program = TOKEN_PROGRAM): TokenAccount => ({
  mint,
  amountRaw,
  decimals,
  program,
});

const price = (mint: string, priceUsd: number | null, totalReserveUsd: number | null): CgTokenPrice => ({
  mint: mint as Mint,
  name: mint,
  symbol: mint.slice(0, 4),
  decimals: 6,
  imageUrl: null,
  priceUsd,
  totalReserveUsd,
});

const M = BigInt(1_000_000); // one whole token at 6 decimals

function scanner({
  spl = [] as TokenAccount[],
  t22 = [] as TokenAccount[],
  prices = [] as CgTokenPrice[],
  rpcFails = false,
} = {}) {
  const exitFor = vi.fn<HoldingsDeps["exitFor"]>(async (_mint, usd) => ({ kind: "quote_error", usd, message: "stub" }));
  const simulateSell = vi.fn<HoldingsDeps["simulateSell"]>(async () => ({ kind: "unavailable", reason: "rpc_error" }));
  const tokensMulti = vi.fn(async (mints: Mint[]) => ({
    ok: true as const,
    value: prices.filter((p) => mints.includes(p.mint)),
  }));
  const getHoldings = createHoldingsScanner({
    rpc: {
      tokenAccountsByOwner: async (_owner, filter) => {
        if (rpcFails) return { ok: false, error: { kind: "http", method: "getTokenAccountsByOwner", status: 503 } };
        const programId = "programId" in filter ? filter.programId : "";
        return { ok: true, value: programId === TOKEN_2022_PROGRAM ? t22 : spl };
      },
    },
    cg: { tokensMulti },
    exitFor,
    simulateSell,
    solUsd: async () => 140,
  });
  return { getHoldings, exitFor, simulateSell, tokensMulti };
}

async function scan(s: ReturnType<typeof scanner>) {
  const res = await s.getHoldings(OWNER);
  if (!res.ok) throw new Error(res.error);
  return res.value;
}

describe("getHoldings", () => {
  it("lists SPL and Token-2022 positions, sorted by value with unpriced last", async () => {
    const s = scanner({
      spl: [account(MINTS.unpriced, M), account(MINTS.thin, BigInt(10) * M), account(MINTS.deep, M)],
      t22: [account(MINTS.t22, BigInt(3) * M, 6, TOKEN_2022_PROGRAM)],
      prices: [price(MINTS.thin, 2, 1_000), price(MINTS.deep, 50, 1e9), price(MINTS.t22, 10, 1e6)],
    });
    const { positions } = await scan(s);
    expect(positions.map((p) => [p.mint, p.valueUsd])).toEqual([
      [MINTS.deep, 50],
      [MINTS.t22, 30],
      [MINTS.thin, 20],
      [MINTS.unpriced, null],
    ]);
  });

  it("sums several accounts of one mint and drops empty ones", async () => {
    const s = scanner({
      spl: [account(MINTS.thin, M), account(MINTS.thin, BigInt(2) * M), account(MINTS.deep, BigInt(0))],
      prices: [price(MINTS.thin, 1, 1e9), price(MINTS.deep, 1, 1e9)],
    });
    const { positions } = await scan(s);
    expect(positions.map((p) => [p.mint, p.amountRaw])).toEqual([[MINTS.thin, BigInt(3) * M]]);
  });

  it("marks a position under 0.5% of reserve negligible and quotes only the others", async () => {
    const s = scanner({
      spl: [account(MINTS.deep, BigInt(100) * M), account(MINTS.thin, BigInt(100) * M), account(MINTS.edge, BigInt(5) * M), account(MINTS.unpriced, M)],
      // deep: $100 of a $1M reserve = 0.01%. thin: $100 of $2k = 5%.
      // edge: $5 of exactly $1k = 0.5%, which is not under the line.
      prices: [price(MINTS.deep, 1, 1e6), price(MINTS.thin, 1, 2_000), price(MINTS.edge, 1, 1_000)],
    });
    const { positions } = await scan(s);
    const by = Object.fromEntries(positions.map((p) => [p.mint, p]));
    expect(by[MINTS.deep]).toMatchObject({ liquidity: "negligible", exit: null });
    expect(by[MINTS.thin]).toMatchObject({ liquidity: "thin", exit: { kind: "quote_error", usd: 100 } });
    expect(by[MINTS.edge]).toMatchObject({ liquidity: "thin", exit: { usd: 5 } });
    expect(by[MINTS.unpriced]).toMatchObject({ liquidity: "unpriced", exit: null });
    expect(s.exitFor.mock.calls.map(([mint]) => mint).sort()).toEqual([MINTS.edge, MINTS.thin].sort());
  });

  it("simulates a full sell of the 5 most valuable positions, skipping wSOL and unpriced", async () => {
    const extra = ["11111111111111111111111111111112", "Stake11111111111111111111111111111111111111", "Vote111111111111111111111111111111111111111"];
    const spl = [
      account(MINTS.wsol, BigInt(1000) * M, 9),
      ...[MINTS.deep, MINTS.thin, MINTS.edge, MINTS.t22, ...extra].map((m, i) => account(m, BigInt(i + 1) * M)),
      account(MINTS.unpriced, BigInt(10_000) * M),
    ];
    const prices = [price(MINTS.wsol, 60, 1e9), ...[MINTS.deep, MINTS.thin, MINTS.edge, MINTS.t22, ...extra].map((m) => price(m, 1, 1e9))];
    const s = scanner({ spl, prices });
    const { positions } = await scan(s);
    // Values are 1..7 dollars by list position; the five largest are the last five.
    const expected = [MINTS.t22, ...extra].reverse().concat([MINTS.edge]);
    expect(s.simulateSell.mock.calls.map(([owner, mint, amount]) => [owner, mint, amount]).sort()).toEqual(
      expected.map((m) => [OWNER, m, spl.find((a) => a.mint === m)?.amountRaw]).sort(),
    );
    expect(positions.filter((p) => p.sim).map((p) => p.mint).sort()).toEqual([...expected].sort());
  });

  it("sets NFTs aside and caps how many mints it prices", async () => {
    const many = Array.from({ length: MAX_PRICED_MINTS + 7 }, (_, i) => {
      const bytes = new Uint8Array(32);
      bytes[0] = 1 + (i % 250);
      bytes[1] = 1 + Math.floor(i / 250);
      return account(new PublicKey(bytes).toBase58(), M);
    });
    const s = scanner({ spl: [...many, account(MINTS.nft, BigInt(1), 0)] });
    const { positions, omitted } = await scan(s);
    expect(omitted).toEqual({ nfts: 1, overCap: 7 });
    expect(positions).toHaveLength(MAX_PRICED_MINTS);
    expect(s.tokensMulti.mock.calls[0][0]).toHaveLength(MAX_PRICED_MINTS);
  });

  it("returns the SOL price that turns simulated proceeds into dollars", async () => {
    expect((await scan(scanner())).solUsd).toBe(140);
  });

  it("fails as a whole when a token account list cannot be read", async () => {
    const res = await scanner({ rpcFails: true }).getHoldings(OWNER);
    expect(res.ok).toBe(false);
  });
});
