// Scans a wallet: every position valued, thin ones exit-checked, the five
// largest simulated as full sells on mainnet. Usage: npm run holdings <addr>
import { parseMint } from "@/domain/types";
import { toJsonText } from "@/server/json";
import { countFetch } from "./lib/countFetch";

async function main() {
  process.loadEnvFile(".env.local");
  const owner = parseMint(process.argv[2] ?? "");
  if (!owner) {
    console.error("usage: npm run holdings <wallet address>");
    process.exit(2);
  }
  const counts = countFetch();
  const { getHoldings } = await import("@/server/holdings");
  const started = Date.now();
  const res = await getHoldings(owner);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (!res.ok) {
    console.error("holdings failed:", res.error);
    process.exit(1);
  }
  const { positions, omitted } = res.value;
  for (const p of positions) {
    const value = p.valueUsd === null ? "?" : `$${p.valueUsd.toFixed(2)}`;
    const exit = p.exit ? ` exit=${p.exit.kind === "ok" ? `${(p.exit.exitImpact * 100).toFixed(2)}%` : p.exit.kind}` : "";
    console.log(`${(p.symbol ?? p.mint.slice(0, 8)).padEnd(12)} ${value.padStart(12)}  ${p.liquidity}${exit}${p.sim ? `  sim=${toJsonText(p.sim)}` : ""}`);
  }
  const by = (l: string) => positions.filter((p) => p.liquidity === l).length;
  console.log(
    `positions ${positions.length} (negligible ${by("negligible")}, thin ${by("thin")}, unpriced ${by("unpriced")}); ` +
      `omitted ${toJsonText(omitted)}; exit checks ${positions.filter((p) => p.exit).length}; ` +
      `sims ${positions.filter((p) => p.sim).length}`,
  );
  console.log(`calls ${JSON.stringify(counts())} in ${seconds} s`);
}

void main();
