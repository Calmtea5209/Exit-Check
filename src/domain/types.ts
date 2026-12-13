import { PublicKey } from "@solana/web3.js";

// Every token is keyed by its mint, never by its symbol: symbols collide.
export type Mint = string & { readonly __brand: "Mint" };

const BASE58_32_TO_44 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function parseMint(s: string): Mint | null {
  const trimmed = s.trim();
  if (!BASE58_32_TO_44.test(trimmed)) return null;
  try {
    // Throws unless the string decodes to exactly 32 bytes.
    return new PublicKey(trimmed).toBase58() as Mint;
  } catch {
    return null;
  }
}

export type PoolStat = {
  address: string;
  dex: string;
  reserveUsd: number;
  vol24Usd: number;
  buys24: number;
  sells24: number;
  buyers24: number;
  sellers24: number;
};

// Source: CoinGecko onchain token info + token pools.
// "unknown" when CoinGecko sends no value: never read it as revoked.
export type Authority = "active" | "revoked" | "unknown";

export type TokenSnapshot = {
  mint: Mint;
  symbol: string;
  name: string;
  image?: string;
  decimals: number;
  priceUsd: number | null;
  pools: PoolStat[]; // sorted by reserve, largest first
  totalReserveUsd: number;
  vol24Usd: number;
  turnover: number; // vol24Usd / totalReserveUsd
  honeypot: "yes" | "no" | "unknown";
  mintAuthority: Authority;
  freezeAuthority: Authority;
  top10Pct: number | null;
  devHoldingPct: number | null;
  gtScore: number | null;
  fetchedAt: number;
};

export type Quote = {
  inAmount: bigint;
  outAmount: bigint;
  priceImpactPct: number;
  route: string[];
};

export type Verdict = "green" | "amber" | "red";

export type Reason =
  | { code: "honeypot" }
  | { code: "mint_authority" }
  | { code: "freeze_authority" }
  | { code: "volume_not_depth"; turnover: number }
  | { code: "one_sided"; buyers: number; sellers: number }
  | { code: "exit_cost"; pct: number };

// Derived by a pure function from a snapshot and quotes.
export type ExitCheck =
  | {
      kind: "ok";
      usd: number;
      entryImpact: number;
      exitImpact: number;
      roundTripIfSettles: number;
      maxSafeUsd: number | null;
      verdict: Verdict;
      reasons: Reason[];
    }
  // Jupiter explicitly reported that no route exists.
  | { kind: "no_route"; usd: number; reasons: Reason[] }
  // Rate limits, timeouts and other failures. Never read as "no route".
  | { kind: "quote_error"; usd: number; message: string };

// Mainnet simulation of selling an owner's whole position.
export type SellSim =
  | {
      kind: "ok";
      solOut: number;
      quotedSolOut: number;
      computeUnits: number;
      simulatedAt: number;
    }
  // The transaction itself failed: honeypot, frozen account or transfer hook.
  | { kind: "reverted"; error: string; logsTail: string[] }
  // The swap never ran. owner_unfunded: the owner has too little SOL to pay
  // the fee or open the temporary wSOL account, which says nothing about the token.
  | { kind: "unavailable"; reason: "no_route" | "rpc_error" | "quote_error" | "owner_unfunded" };

export type Position = {
  mint: Mint;
  amountRaw: bigint;
  valueUsd: number | null;
  exit: ExitCheck | null;
  sim: SellSim | null;
};
