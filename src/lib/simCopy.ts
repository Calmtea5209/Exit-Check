import type { TokenSimGap } from "@/domain/simResult";
import type { SellSim } from "@/domain/types";

type SellSimGap = Extract<SellSim, { kind: "unavailable" }>["reason"];

// Why a mainnet simulation did not run, in words. None of these is about
// the token itself, so the UI shows them in grey, never red.
export const SIM_GAP_TEXT: Record<TokenSimGap | SellSimGap, string> = {
  is_sol: "Every simulated sell here pays out in SOL, so SOL itself has nothing to sell into. The quotes above sell it for USDC.",
  coingecko_error: "CoinGecko's recent trades didn't load, so there was no holder to simulate.",
  no_pool: "CoinGecko lists no pool, so there was no holder to simulate.",
  no_recent_buyers: "Nobody bought this token recently, so there was no holder to simulate.",
  no_holder: "None of the most recent buyers still holds it, so there was no holder to simulate.",
  no_funded_holder: "The recent holders have too little SOL to pay the network fee.",
  owner_unfunded: "This wallet has too little SOL to pay the network fee, so the sell wasn't tried.",
  no_route: "Jupiter has no route to sell it for SOL, so there was nothing to simulate.",
  quote_error: "Jupiter didn't return a sell transaction. Try again in a moment.",
  rpc_error: "The Solana node didn't answer. Try again in a moment.",
};

export const solscanAccount = (address: string) => `https://solscan.io/account/${address}`;
