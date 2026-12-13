// Prints the TokenSnapshot for a mint: npm run snap <mint>
import { inspect } from "node:util";
import { parseMint } from "@/domain/types";
import { coingecko } from "@/server/coingecko";
import { getSnapshot } from "@/server/snapshot";

async function main() {
  process.loadEnvFile(".env.local");
  const mint = parseMint(process.argv[2] ?? "");
  if (!mint) {
    console.error("usage: npm run snap <mint>");
    process.exit(2);
  }
  const res = await getSnapshot(mint);
  if (!res.ok) {
    console.error("CoinGecko error:", res.error);
    process.exit(1);
  }
  // inspect, not JSON.stringify, so an Infinity turnover prints as Infinity.
  console.log(inspect(res.value, { depth: null, colors: false }));
  console.log(`CoinGecko calls: ${coingecko().callsToday()}`);
}

void main();
