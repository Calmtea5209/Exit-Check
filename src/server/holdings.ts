import "server-only";
import { TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "@/domain/address";
import { collectHeld, type HeldToken, type Holding, type Omitted, rankHoldings } from "@/domain/holdings";
import type { ExitCheck, Mint, SellSim } from "@/domain/types";
import { parseMint } from "@/domain/types";
import { type CoinGeckoClient, coingecko } from "./coingecko";
import { computeExit } from "./exitCheck";
import { quote, SOL_MINT, USDC_MINT } from "./jupiter";
import { rpc, type RpcClient } from "./rpc";
import { simulateSell } from "./simulate";

export const SIMULATED_POSITIONS = 5;
const ONE_SOL = BigInt(1_000_000_000);
// Each exit check costs 3 Jupiter quotes; 20 of them take about 8 s.
const MAX_EXIT_QUOTES = 20;

// solUsd prices the simulated proceeds; null when Jupiter could not price SOL.
export type HoldingsScan = { owner: string; positions: Holding[]; omitted: Omitted; solUsd: number | null };
export type HoldingsResult = { ok: true; value: HoldingsScan } | { ok: false; error: string };

export type HoldingsDeps = {
  rpc: Pick<RpcClient, "tokenAccountsByOwner">;
  cg: Pick<CoinGeckoClient, "tokensMulti">;
  exitFor: (mint: Mint, usd: number) => Promise<ExitCheck>;
  simulateSell: (owner: string, mint: Mint, amountRaw: bigint) => Promise<SellSim>;
  solUsd: () => Promise<number | null>;
};

export function createHoldingsScanner({ rpc, cg, exitFor, simulateSell, solUsd }: HoldingsDeps) {
  // Every SPL and Token-2022 position of `owner`, valued and sorted by value.
  // Thin positions get an exit check; the 5 largest get a mainnet sell simulation.
  return async function getHoldings(owner: string): Promise<HoldingsResult> {
    const solPrice = solUsd();
    const lists = await Promise.all(
      [TOKEN_PROGRAM, TOKEN_2022_PROGRAM].map((programId) => rpc.tokenAccountsByOwner(owner, { programId })),
    );
    const accounts: HeldToken[] = [];
    for (const list of lists) {
      if (!list.ok) return { ok: false, error: `token accounts: ${list.error.kind}` };
      for (const a of list.value) {
        const mint = parseMint(a.mint);
        if (mint) accounts.push({ mint, amountRaw: a.amountRaw, decimals: a.decimals });
      }
    }

    const { held, omitted } = collectHeld(accounts);
    const prices = held.length ? await cg.tokensMulti(held.map((h) => h.mint)) : { ok: true as const, value: [] };
    if (!prices.ok) return { ok: false, error: `prices: ${prices.error.kind}` };
    const positions = rankHoldings(held, prices.value);

    const quoted = positions.filter((p) => p.liquidity === "thin").slice(0, MAX_EXIT_QUOTES);
    // Selling wSOL for SOL is an unwrap, not a trade.
    const simulated = positions
      .filter((p) => p.valueUsd !== null && p.mint !== SOL_MINT)
      .slice(0, SIMULATED_POSITIONS);
    await Promise.all([
      ...quoted.map(async (p) => {
        p.exit = await exitFor(p.mint, p.valueUsd as number);
      }),
      ...simulated.map(async (p) => {
        p.sim = await simulateSell(owner, p.mint, p.amountRaw);
      }),
    ]);
    return { ok: true, value: { owner, positions, omitted, solUsd: await solPrice } };
  };
}

let scanner: ReturnType<typeof createHoldingsScanner> | undefined;
export function getHoldings(owner: string): Promise<HoldingsResult> {
  scanner ??= createHoldingsScanner({
    rpc: rpc(),
    cg: coingecko(),
    exitFor: (mint, usd) => computeExit(mint, usd),
    simulateSell,
    solUsd: async () => {
      const q = await quote(SOL_MINT, USDC_MINT, ONE_SOL);
      return q.kind === "ok" ? Number(q.quote.outAmount) / 1e6 : null;
    },
  });
  return scanner(owner);
}
