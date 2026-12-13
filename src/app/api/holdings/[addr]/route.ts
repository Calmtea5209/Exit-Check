import { connection, type NextRequest } from "next/server";
import { parseMint } from "@/domain/types";
import { getHoldings } from "@/server/holdings";
import { jsonResponse } from "@/server/json";

export const maxDuration = 60;

// GET /api/holdings/<wallet>: every position valued and sorted by value,
// thin ones exit-checked, the five largest simulated as full sells.
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/holdings/[addr]">) {
  await connection();
  const owner = parseMint((await ctx.params).addr);
  if (!owner) return jsonResponse({ error: "addr must be a Solana wallet address" }, 400);
  const res = await getHoldings(owner);
  return res.ok ? jsonResponse(res.value) : jsonResponse({ error: res.error }, 502);
}
