// Simulates a real recent buyer selling about $usd of a token on mainnet.
// Usage: npm run sim <mint> <usd>
import { parseMint } from "@/domain/types";
import { toJsonText } from "@/server/json";
import { countFetch } from "./lib/countFetch";

async function main() {
  process.loadEnvFile(".env.local");
  const mint = parseMint(process.argv[2] ?? "");
  const usd = Number(process.argv[3]);
  if (!mint || !Number.isFinite(usd) || usd <= 0) {
    console.error("usage: npm run sim <mint> <usd>");
    process.exit(2);
  }
  const counts = countFetch();
  const { simulateForToken } = await import("@/server/simulate");
  const started = Date.now();
  const result = await simulateForToken(mint, usd);
  console.log(toJsonText(result, 2));
  if (result.kind === "simulated" && result.sim.kind === "ok") {
    const { solOut, quotedSolOut } = result.sim;
    const diff = ((solOut - quotedSolOut) / quotedSolOut) * 100;
    console.log(`solOut ${solOut.toFixed(6)} SOL vs quoted ${quotedSolOut.toFixed(6)} SOL (${diff.toFixed(3)}%)`);
  }
  console.log(`calls ${JSON.stringify(counts())} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

void main();
