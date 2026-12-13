import "server-only";
import { lamportsForUsd } from "@/domain/metrics";
import { classifySimulation, isSlippageRevert, type TokenSim } from "@/domain/simResult";
import type { Mint, SellSim } from "@/domain/types";
import { type CoinGeckoClient, coingecko } from "./coingecko";
import {
  buildSwapFor,
  quote as jupiterQuote,
  quoteForSwap,
  type QuoteResult,
  SOL_MINT,
  type SwapClient,
  USDC_MINT,
} from "./jupiter";
import { rpc, type RpcClient } from "./rpc";

// A simulation has no MEV to guard against, so a wide band only keeps a
// pool that moved between quote and simulation from failing the min-out check.
const SLIPPAGE_BPS = 500;
const MAX_CANDIDATES = 6;
const MAX_OWNERS_TRIED = 3;
const PROBE_USD = 10;
const ONE_SOL = BigInt(1_000_000_000);
const ZERO = BigInt(0);

export type SimDeps = {
  rpc: Pick<RpcClient, "tokenAccountsByOwner" | "simulateTransaction">;
  swap: SwapClient;
  quote: (inMint: string, outMint: string, amountRaw: bigint) => Promise<QuoteResult>;
  cg: Pick<CoinGeckoClient, "tokenPools" | "poolTrades">;
  now?: () => number;
};

export function createSimulator({ rpc, swap, quote, cg, now = Date.now }: SimDeps) {
  // Sells `amountRaw` of `owner`'s tokens on mainnet state, without a signature.
  async function simulateSell(owner: string, mint: Mint, amountRaw: bigint): Promise<SellSim> {
    for (let attempt = 1; ; attempt++) {
      const q = await swap.quoteForSwap(mint, SOL_MINT, amountRaw, SLIPPAGE_BPS);
      if (q.kind !== "ok") return { kind: "unavailable", reason: q.kind };
      const tx = await swap.buildSwapFor(owner, q.swapQuote);
      if (tx.kind !== "ok") return { kind: "unavailable", reason: "quote_error" };
      const sim = await rpc.simulateTransaction(tx.txBase64);
      if (!sim.ok) return { kind: "unavailable", reason: "rpc_error" };
      const verdict = classifySimulation(sim.value, owner, q.swapQuote.quote.outAmount, now());
      if (verdict.kind !== "reverted" || !isSlippageRevert(sim.value.logs) || attempt === 2) {
        return verdict;
      }
    }
  }

  // Raw token balance of each recent buyer of the main pool that still holds.
  async function recentHolders(mint: Mint): Promise<TokenSim | { owner: string; amountRaw: bigint }[]> {
    const pools = await cg.tokenPools(mint);
    if (!pools.ok) return gap("coingecko_error", `token pools: ${pools.error.kind}`);
    const main = pools.value.reduce<(typeof pools.value)[number] | null>(
      (best, p) => (!best || p.reserveUsd > best.reserveUsd ? p : best),
      null,
    );
    if (!main) return gap("no_pool", "CoinGecko lists no pool for this token");

    const trades = await cg.poolTrades(main.address);
    if (!trades.ok) return gap("coingecko_error", `pool trades: ${trades.error.kind}`);
    // A buy of this token is any trade that ends in it. The biggest buyers
    // come first, so the holder picked is likely to hold the size asked for.
    const bought = new Map<string, number>();
    for (const t of trades.value) {
      if (t.toToken === mint) bought.set(t.trader, (bought.get(t.trader) ?? 0) + t.volumeUsd);
    }
    const buyers = [...bought].sort((a, b) => b[1] - a[1]).map(([trader]) => trader);
    if (buyers.length === 0) return gap("no_recent_buyers", `no buys in the last ${trades.value.length} trades`);

    const candidates = buyers.slice(0, MAX_CANDIDATES);
    const balances = await Promise.all(candidates.map((o) => rpc.tokenAccountsByOwner(o, { mint })));
    if (balances.every((b) => !b.ok)) return gap("rpc_error", "could not read any buyer's balance");
    const holders = candidates
      .map((owner, i) => {
        const b = balances[i];
        const amountRaw = b.ok ? b.value.reduce((sum, a) => sum + a.amountRaw, ZERO) : ZERO;
        return { owner, amountRaw };
      })
      .filter((h) => h.amountRaw > ZERO)
      .sort((a, b) => (b.amountRaw > a.amountRaw ? 1 : b.amountRaw < a.amountRaw ? -1 : 0));
    if (holders.length === 0) {
      return gap("no_holder", `none of the ${candidates.length} most recent buyers still holds the token`);
    }
    return holders;
  }

  // Raw tokens worth `usd` at mid, and the USD value of one raw token.
  async function midSizing(mint: Mint, usd: number) {
    const sol = await quote(SOL_MINT, USDC_MINT, ONE_SOL);
    if (sol.kind !== "ok") return gap("quote_error", "could not price SOL");
    const solUsd = Number(sol.quote.outAmount) / 1e6;
    const probeLamports = lamportsForUsd(PROBE_USD, sol.quote);
    const usdLamports = lamportsForUsd(usd, sol.quote);
    if (!probeLamports || !usdLamports) return gap("quote_error", `$${usd} rounds to zero lamports`);
    const probe = await quote(SOL_MINT, mint, probeLamports);
    if (probe.kind === "no_route") return gap("no_route", `Jupiter: ${probe.code}`);
    if (probe.kind !== "ok") return gap("quote_error", probe.message);
    const { inAmount, outAmount } = probe.quote;
    if (outAmount === ZERO) return gap("quote_error", "probe bought zero tokens");
    return {
      solUsd,
      tokensForUsd: (usdLamports * outAmount) / inAmount,
      usdPerRaw: (Number(inAmount) / Number(outAmount) / 1e9) * solUsd,
    };
  }

  // A real recent buyer selling about `usd` worth, so the page can say
  // "a real holder selling $X". Tries the next holder if one has no SOL.
  async function simulateForToken(mint: Mint, usd: number): Promise<TokenSim> {
    if (mint === SOL_MINT) return gap("is_sol", "SOL is what a simulated sell pays out in");
    const [holders, sizing] = await Promise.all([recentHolders(mint), midSizing(mint, usd)]);
    if (!Array.isArray(holders)) return holders;
    if ("kind" in sizing) return sizing;

    for (const { owner, amountRaw } of holders.slice(0, MAX_OWNERS_TRIED)) {
      const tokensSoldRaw = amountRaw < sizing.tokensForUsd ? amountRaw : sizing.tokensForUsd;
      const sim = await simulateSell(owner, mint, tokensSoldRaw);
      if (sim.kind === "unavailable" && sim.reason === "owner_unfunded") continue;
      return {
        kind: "simulated",
        owner,
        tokensSoldRaw,
        usdApprox: Number(tokensSoldRaw) * sizing.usdPerRaw,
        solUsd: sizing.solUsd,
        sim,
      };
    }
    return gap("no_funded_holder", "no holder tried had enough SOL to pay the fee");
  }

  return { simulateSell, simulateForToken };
}

function gap(reason: Extract<TokenSim, { kind: "unavailable" }>["reason"], message: string) {
  return { kind: "unavailable", reason, message } as const;
}

let simulator: ReturnType<typeof createSimulator> | undefined;
function live() {
  simulator ??= createSimulator({
    rpc: rpc(),
    swap: { quoteForSwap, buildSwapFor },
    quote: jupiterQuote,
    cg: coingecko(),
  });
  return simulator;
}

export const simulateSell = (owner: string, mint: Mint, amountRaw: bigint) =>
  live().simulateSell(owner, mint, amountRaw);
export const simulateForToken = (mint: Mint, usd: number) => live().simulateForToken(mint, usd);
