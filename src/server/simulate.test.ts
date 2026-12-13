import { Keypair, MessageV0, PublicKey, VersionedTransaction } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import teneoPools from "../../test/fixtures/cg/teneo-pools.json";
import teneoTrades from "../../test/fixtures/cg/teneo-trades.json";
import solUsdc from "../../test/fixtures/jup/sol-usdc.json";
import teneoProbe from "../../test/fixtures/jup/teneo-probe.json";
import quoteTeneoSell from "../../test/fixtures/sim/quote-teneo-sell.json";
import rpcErrorBadTx from "../../test/fixtures/sim/rpc-error-bad-tx.json";
import simOkTeneo from "../../test/fixtures/sim/sim-ok-teneo.json";
import simOkWsolHolder from "../../test/fixtures/sim/sim-ok-wsol-holder.json";
import simOkWsolHolderDust from "../../test/fixtures/sim/sim-ok-wsol-holder-dust.json";
import simRevertedFrozen from "../../test/fixtures/sim/sim-reverted-frozen.json";
import simRevertedOversell from "../../test/fixtures/sim/sim-reverted-oversell.json";
import simUnfunded from "../../test/fixtures/sim/sim-unfunded.json";
import simUnfundedRent from "../../test/fixtures/sim/sim-unfunded-rent.json";
import swapTeneo from "../../test/fixtures/sim/swap-teneo.json";
import tokenAccountsEmpty from "../../test/fixtures/sim/token-accounts-empty.json";
import tokenAccountsHolder from "../../test/fixtures/sim/token-accounts-holder.json";
import { poolsResponse, tradesResponse } from "@/domain/coingecko-schema";
import type { Mint } from "@/domain/types";
import { WSOL_MINT } from "@/domain/simResult";
import { createJupiterClient, createSwapClient, type Transport } from "./jupiter";
import { createRpcClient } from "./rpc";
import { createSimulator } from "./simulate";

const TENEO = "9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ" as Mint;
// The holder the TENEO swap and simulation were recorded for.
const HOLDER = swapTeneo.owner;
const HOLDER_BALANCE = BigInt(tokenAccountsHolder.result.value[0].account.data.parsed.info.tokenAmount.amount);
// Recent TENEO buyers in teneo-trades.json.
const BUYERS = [
  "5JTAL2eenHvPTCjS2FXkWTTCj1PZw3rViZrqeiFD3XDi",
  HOLDER,
  "91yFgsE6Wh95Pibmn6rUHKdCfMC4cnHMMTwQfJtHG7DA",
  "k8NdAmCjHfYCGkPYZQgkHsVe8UPtzL3eH1v1ziMAuZ2",
  "2heatN2NQ4CrfjmbCngaMu9WUGAHU6tf6RwB2eFQhQvT",
  "59EHMioCgrqtpLCZ7fMf9buSRFpYyRJDbssUdPBHTbZ7",
  "6g2LsohC5LE2G8MtgTDqxAE9yENGm4zuFShJqRaSufUV",
];

type HttpReply = { status: number; body: unknown } | Error;

// An empty transaction paid by `owner`, standing in for a Jupiter swap built
// for an owner nothing was recorded for.
function txPaidBy(owner: string): string {
  const message = MessageV0.compile({
    payerKey: new PublicKey(owner),
    instructions: [],
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
  });
  return Buffer.from(new VersionedTransaction(message).serialize()).toString("base64");
}

function feePayerOf(txBase64: string): string {
  return VersionedTransaction.deserialize(Buffer.from(txBase64, "base64")).message.staticAccountKeys[0].toBase58();
}

function accountsHolding(amount: bigint) {
  const reply = structuredClone(tokenAccountsHolder);
  reply.result.value[0].account.data.parsed.info.tokenAmount.amount = amount.toString();
  return reply;
}

const ok = (body: unknown): HttpReply => ({ status: 200, body });

type Setup = {
  // simulateTransaction reply for each fee payer, played in order.
  sims?: Record<string, HttpReply[]>;
  // getTokenAccountsByOwner reply for each owner; empty when absent.
  balances?: Record<string, HttpReply>;
  quoteReply?: HttpReply;
  swapReply?: (owner: string) => HttpReply;
  trades?: unknown;
};

function harness({
  sims = { [HOLDER]: [ok(simOkTeneo)] },
  balances = { [HOLDER]: ok(tokenAccountsHolder) },
  quoteReply = ok(quoteTeneoSell),
  swapReply = (owner) =>
    ok({ swapTransaction: owner === HOLDER ? swapTeneo.swapTransaction : txPaidBy(owner) }),
  trades = teneoTrades,
}: Setup = {}) {
  const rpcCalls: { method: string; owner: string }[] = [];
  const rpcFetch = async (_url: unknown, init?: RequestInit): Promise<Response> => {
    const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: [string] };
    const owner = method === "simulateTransaction" ? feePayerOf(params[0]) : params[0];
    rpcCalls.push({ method, owner });
    const reply =
      method === "simulateTransaction"
        ? (sims[owner]?.shift() ?? new Error(`no simulation for ${owner}`))
        : (balances[owner] ?? ok(tokenAccountsEmpty));
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };

  const jupiter: Transport = async (url, init) => {
    const reply = url.includes("/swap/v1/swap")
      ? swapReply((JSON.parse(String(init?.body)) as { userPublicKey: string }).userPublicKey)
      : quoteReply;
    if (reply instanceof Error) return { kind: "failed", message: reply.message };
    return { kind: "reply", status: reply.status, json: reply.body };
  };

  // Mid comes from the cached quote client: SOL→USDC, then a SOL→TENEO probe.
  const midFetch = async (url: string | URL | Request): Promise<Response> =>
    new Response(JSON.stringify(String(url).includes("outputMint=EPjF") ? solUsdc : teneoProbe));

  const sim = createSimulator({
    rpc: createRpcClient({ url: "http://rpc.test", fetch: rpcFetch as typeof fetch, minSpacingMs: 0, backoffMs: [0] }),
    swap: createSwapClient(jupiter),
    quote: createJupiterClient({ fetch: midFetch as typeof fetch, minSpacingMs: 0 }),
    cg: {
      tokenPools: async () => ({ ok: true, value: poolsResponse.parse(teneoPools) }),
      poolTrades: async () =>
        trades === null
          ? { ok: false, error: { kind: "rate_limited", path: "/trades" } }
          : { ok: true, value: tradesResponse.parse(trades) },
    },
    now: () => 1_000,
  });
  const simulations = () => rpcCalls.filter((c) => c.method === "simulateTransaction");
  const balanceReads = () => rpcCalls.filter((c) => c.method === "getTokenAccountsByOwner");
  return { ...sim, simulations, balanceReads };
}

const sell = (h: ReturnType<typeof harness>, owner = HOLDER) =>
  h.simulateSell(owner, TENEO, BigInt(quoteTeneoSell.inAmount));

describe("simulateSell classification", () => {
  it("reports the SOL that lands in the owner's wallet against the quote", async () => {
    const { preBalances, postBalances } = simOkTeneo.result.value;
    expect(await sell(harness())).toEqual({
      kind: "ok",
      // The owner, as fee payer, is account 0. They held no wSOL.
      solOut: (postBalances[0] - preBalances[0]) / 1e9,
      quotedSolOut: Number(quoteTeneoSell.outAmount) / 1e9,
      computeUnits: simOkTeneo.result.value.unitsConsumed,
      simulatedAt: 1_000,
    });
  });

  it("does not count wSOL the owner already held as proceeds", async () => {
    const owner = simOkWsolHolder.owner;
    const h = harness({
      sims: { [owner]: [ok(simOkWsolHolder.reply)] },
      quoteReply: ok({ ...quoteTeneoSell, outAmount: simOkWsolHolder.quotedLamports }),
    });
    const result = await sell(h, owner);
    if (result.kind !== "ok") throw new Error(`expected ok, got ${result.kind}`);
    // The unwrap moved ~141k pre-existing wSOL into native SOL.
    expect(result.solOut / result.quotedSolOut).toBeCloseTo(1, 2);
  });

  it("does not count the rent of the owner's closed wSOL account as proceeds", async () => {
    // A real NVDAx holder selling about a cent: the unwrap closed their wSOL
    // account, whose ~0.0015 SOL rent once read as 7× the quoted proceeds.
    const owner = simOkWsolHolderDust.owner;
    const h = harness({
      sims: { [owner]: [ok(simOkWsolHolderDust.reply)] },
      quoteReply: ok({ ...quoteTeneoSell, outAmount: simOkWsolHolderDust.quotedLamports }),
    });
    const result = await sell(h, owner);
    if (result.kind !== "ok") throw new Error(`expected ok, got ${result.kind}`);
    // Within the 5,000-lamport fee plus priority fee of the quote.
    expect(Math.abs(result.solOut - result.quotedSolOut)).toBeLessThan(0.00001);
  });

  it("reads a failed swap as reverted, with the last 3 log lines", async () => {
    const logs = simRevertedOversell.result.value.logs;
    expect(await sell(harness({ sims: { [HOLDER]: [ok(simRevertedOversell)] } }))).toEqual({
      kind: "reverted",
      error: JSON.stringify(simRevertedOversell.result.value.err),
      logsTail: logs.slice(-3),
    });
  });

  it("reads a sell from an account the issuer froze as reverted", async () => {
    const owner = simRevertedFrozen.owner;
    const result = await sell(harness({ sims: { [owner]: [ok(simRevertedFrozen.reply)] } }), owner);
    // Token program error 17 is AccountFrozen.
    expect(result).toMatchObject({ kind: "reverted", error: '{"InstructionError":[3,{"Custom":17}]}' });
  });

  it("re-quotes once when the swap failed only on slippage", async () => {
    const slipped = structuredClone(simRevertedOversell);
    slipped.result.value.logs.push("Program log: Error Code: SlippageToleranceExceeded. Error Number: 6001.");
    const h = harness({ sims: { [HOLDER]: [ok(slipped), ok(simOkTeneo)] } });
    expect((await sell(h)).kind).toBe("ok");
    expect(h.simulations()).toHaveLength(2);
  });

  it("does not retry a revert that is not slippage", async () => {
    const h = harness({ sims: { [HOLDER]: [ok(simRevertedOversell), ok(simOkTeneo)] } });
    expect((await sell(h)).kind).toBe("reverted");
    expect(h.simulations()).toHaveLength(1);
  });

  it("reads an owner who cannot pay the fee as unavailable owner_unfunded, never reverted", async () => {
    expect(await sell(harness({ sims: { [HOLDER]: [ok(simUnfunded)] } }))).toEqual({
      kind: "unavailable",
      reason: "owner_unfunded",
    });
  });

  it("reads an owner who cannot fund the temporary wSOL account as unavailable owner_unfunded, never reverted", async () => {
    const owner = simUnfundedRent.owner;
    const result = await sell(harness({ sims: { [owner]: [ok(simUnfundedRent.reply)] } }), owner);
    expect(result).toEqual({ kind: "unavailable", reason: "owner_unfunded" });
  });

  it.each<[string, HttpReply]>([
    ["a JSON-RPC error", ok(rpcErrorBadTx)],
    ["an HTTP 500", { status: 500, body: "oops" }],
    ["a network failure", new TypeError("fetch failed")],
    ["a success without balances", ok({ jsonrpc: "2.0", id: 1, result: { value: { err: null, logs: [] } } })],
  ])("reads %s from the RPC as unavailable rpc_error, never reverted", async (_name, reply) => {
    expect(await sell(harness({ sims: { [HOLDER]: [reply] } }))).toEqual({
      kind: "unavailable",
      reason: "rpc_error",
    });
  });

  it.each<[string, Setup]>([
    ["a failed quote", { quoteReply: { status: 500, body: { error: "Internal error" } } }],
    ["a rate-limited quote", { quoteReply: new Error("rate limited (HTTP 429)") }],
    ["a failed swap build", { swapReply: () => ({ status: 500, body: { error: "boom" } }) }],
    ["a swap paid by someone else", { swapReply: () => ok({ swapTransaction: txPaidBy(BUYERS[0]) }) }],
  ])("reads %s as unavailable quote_error and simulates nothing", async (_name, setup) => {
    const h = harness(setup);
    expect(await sell(h)).toEqual({ kind: "unavailable", reason: "quote_error" });
    expect(h.simulations()).toHaveLength(0);
  });

  it("reads Jupiter's no-route answer as unavailable no_route", async () => {
    const h = harness({
      quoteReply: { status: 400, body: { error: "No routes found", errorCode: "NO_ROUTES_FOUND" } },
    });
    expect(await sell(h)).toEqual({ kind: "unavailable", reason: "no_route" });
  });
});

describe("simulateForToken owner selection", () => {
  it("does not simulate SOL itself, since every simulated sell pays out in SOL", async () => {
    const h = harness();
    const result = await h.simulateForToken(WSOL_MINT as Mint, 100);
    expect(result).toMatchObject({ kind: "unavailable", reason: "is_sol" });
    expect(h.balanceReads()).toEqual([]);
  });

  it("simulates the recent buyer holding the most, selling about $usd", async () => {
    const h = harness({
      balances: { [BUYERS[0]]: ok(accountsHolding(BigInt(5))), [HOLDER]: ok(tokenAccountsHolder) },
    });
    const result = await h.simulateForToken(TENEO, 100);
    if (result.kind !== "simulated") throw new Error(`expected simulated, got ${JSON.stringify(result)}`);
    expect(result.owner).toBe(HOLDER);
    expect(result.tokensSoldRaw < HOLDER_BALANCE).toBe(true);
    expect(result.usdApprox).toBeCloseTo(100, 6);
    expect(result.solUsd).toBe(Number(solUsdc.outAmount) / 1e6);
    expect(result.sim.kind).toBe("ok");
  });

  it("sells the whole balance when it is worth less than $usd", async () => {
    const result = await harness().simulateForToken(TENEO, 10_000_000);
    expect(result).toMatchObject({ kind: "simulated", owner: HOLDER, tokensSoldRaw: HOLDER_BALANCE });
  });

  it("reads the balances of the 6 recent buyers who bought the most", async () => {
    // BUYERS[0] buys newest and least; each older buyer bought more.
    const buy = teneoTrades.data.find((t) => t.attributes.to_token_address === TENEO)!;
    const trades = {
      data: BUYERS.map((trader, i) => ({
        ...buy,
        attributes: { ...buy.attributes, tx_from_address: trader, volume_in_usd: String(i + 1) },
      })),
    };
    const h = harness({ trades });
    await h.simulateForToken(TENEO, 100);
    expect(h.balanceReads().map((c) => c.owner)).toEqual(BUYERS.slice(1).reverse());
  });

  it("moves to the next holder when the largest cannot pay the fee", async () => {
    const rich = BUYERS[2];
    const h = harness({
      balances: { [rich]: ok(accountsHolding(HOLDER_BALANCE * BigInt(2))), [HOLDER]: ok(tokenAccountsHolder) },
      sims: { [rich]: [ok(simUnfunded)], [HOLDER]: [ok(simOkTeneo)] },
    });
    const result = await h.simulateForToken(TENEO, 100);
    expect(result).toMatchObject({ kind: "simulated", owner: HOLDER, sim: { kind: "ok" } });
  });

  it("is unavailable, with no simulation, when no recent buyer still holds", async () => {
    const h = harness({ balances: {} });
    const result = await h.simulateForToken(TENEO, 100);
    expect(result).toMatchObject({ kind: "unavailable", reason: "no_holder" });
    expect(h.simulations()).toHaveLength(0);
  });

  it("is unavailable when the trades cannot be read", async () => {
    const result = await harness({ trades: null }).simulateForToken(TENEO, 100);
    expect(result).toMatchObject({ kind: "unavailable", reason: "coingecko_error" });
  });

  it("is unavailable when the trades hold no buy", async () => {
    const sellsOnly = { data: teneoTrades.data.filter((t) => t.attributes.to_token_address !== TENEO) };
    const result = await harness({ trades: sellsOnly }).simulateForToken(TENEO, 100);
    expect(result).toMatchObject({ kind: "unavailable", reason: "no_recent_buyers" });
  });
});
