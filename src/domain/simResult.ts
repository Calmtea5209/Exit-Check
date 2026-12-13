import type { SellSim } from "./types";

// What simulateTransaction reported, already parsed at the RPC boundary.
export type SimulationReport = {
  err: unknown; // the runtime's TransactionError, or null on success
  logs: string[];
  unitsConsumed: number;
  // Null when the node left out the balances, so nothing can be measured.
  balances: {
    feePayerLamports: { pre: bigint; post: bigint };
    tokens: { pre: TokenBalance[]; post: TokenBalance[] };
  } | null;
};

// `lamports` is the token account's own SOL: for wSOL, the wrapped amount plus rent.
export type TokenBalance = { mint: string; owner: string | null; amountRaw: bigint; lamports: bigint };

export const WSOL_MINT = "So11111111111111111111111111111111111111112";

// Errors the runtime raises before any program runs, because the fee payer
// cannot pay. They say nothing about the token, so they never count as
// reverted: the swap was not attempted.
const FEE_PAYER_ERRORS = [
  "AccountNotFound",
  "InvalidAccountForFee", // seen for an address that never held SOL
  "InsufficientFundsForFee",
  "InsufficientFundsForRent",
];

// The System program's "insufficient lamports", raised when the owner cannot
// fund rent for an account the swap opens (the temporary wSOL account). In
// a sell only the owner pays through the System program.
const SYSTEM_SHORT_OF_LAMPORTS = "Program 11111111111111111111111111111111 failed: custom program error: 0x1";

const LOGS_TAIL = 3;
const LAMPORTS_PER_SOL = 1e9;

// `owner` must be the transaction's fee payer.
export function classifySimulation(
  report: SimulationReport,
  owner: string,
  quotedLamports: bigint,
  simulatedAt: number,
): SellSim {
  const { err, logs, unitsConsumed, balances } = report;
  if (err !== null) {
    const error = typeof err === "string" ? err : JSON.stringify(err);
    if (FEE_PAYER_ERRORS.includes(errorName(err)) || logs.includes(SYSTEM_SHORT_OF_LAMPORTS)) {
      return { kind: "unavailable", reason: "owner_unfunded" };
    }
    return { kind: "reverted", error, logsTail: logs.slice(-LOGS_TAIL) };
  }
  // A success without balances cannot be measured; that is the node's gap.
  if (!balances) return { kind: "unavailable", reason: "rpc_error" };
  // Native SOL plus the owner's wSOL accounts. Unwrapping closes their wSOL
  // account, which moves its wSOL and its rent into the native balance;
  // counting the account's lamports, not its token amount, nets out both.
  const { feePayerLamports: lamports, tokens } = balances;
  const received = lamports.post - lamports.pre + wsolOf(owner, tokens.post) - wsolOf(owner, tokens.pre);
  return {
    kind: "ok",
    solOut: Number(received) / LAMPORTS_PER_SOL,
    quotedSolOut: Number(quotedLamports) / LAMPORTS_PER_SOL,
    computeUnits: unitsConsumed,
    simulatedAt,
  };
}

function wsolOf(owner: string, list: TokenBalance[]): bigint {
  return list
    .filter((b) => b.mint === WSOL_MINT && b.owner === owner)
    .reduce((sum, b) => sum + b.lamports, BigInt(0));
}

// "AccountNotFound" or {"InsufficientFundsForRent":{...}} → the variant name.
function errorName(err: unknown): string {
  if (typeof err === "string") return err;
  if (err && typeof err === "object") return Object.keys(err)[0] ?? "";
  return "";
}

// Jupiter's minimum-out check failed: the pool moved between quote and
// simulation. Worth one retry with a fresh quote before calling it reverted.
export function isSlippageRevert(logs: string[]): boolean {
  return logs.some((l) => l.includes("SlippageToleranceExceeded"));
}

// The token page's simulation: a real recent buyer selling about `usd` worth.
export type TokenSim =
  | {
      kind: "simulated";
      owner: string;
      tokensSoldRaw: bigint;
      usdApprox: number;
      solUsd: number; // the SOL price the sizing used, to show proceeds in USD
      sim: SellSim;
    }
  | { kind: "unavailable"; reason: TokenSimGap; message: string };

export type TokenSimGap =
  | "is_sol" // every simulated sell pays out in SOL, so SOL has nothing to sell into
  | "coingecko_error" // pools or trades could not be read
  | "no_pool"
  | "no_recent_buyers"
  | "no_holder" // no recent buyer still holds the token
  | "no_funded_holder" // holders exist, but none has SOL for the fee
  | "no_route"
  | "quote_error"
  | "rpc_error";
