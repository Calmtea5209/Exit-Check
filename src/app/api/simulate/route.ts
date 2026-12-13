import { connection, type NextRequest } from "next/server";
import { parseMint } from "@/domain/types";
import { jsonResponse } from "@/server/json";
import { simulateForToken } from "@/server/simulate";

export const maxDuration = 60;

const MAX_USD = 10_000_000;

// GET /api/simulate?mint=<mint>&usd=<usd>: a real recent buyer selling about
// $usd of the token, simulated on mainnet. Always a TokenSim on 200.
export async function GET(request: NextRequest) {
  await connection();
  const params = request.nextUrl.searchParams;
  const mint = parseMint(params.get("mint") ?? "");
  if (!mint) return jsonResponse({ error: "mint must be a Solana token address" }, 400);
  const usd = Number(params.get("usd"));
  if (!Number.isFinite(usd) || usd <= 0 || usd > MAX_USD) {
    return jsonResponse({ error: `usd must be a number above 0 and at most ${MAX_USD}` }, 400);
  }
  return jsonResponse(await simulateForToken(mint, usd));
}
