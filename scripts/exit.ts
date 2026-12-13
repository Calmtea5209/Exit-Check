// Usage: npm run exit <mint> <usd>
import { parseMint, type Mint } from "@/domain/types";
import { quoteExit, toExitCheck } from "@/server/exitCheck";

const [mintArg, usdArg] = process.argv.slice(2);
const mint = parseMint(mintArg ?? "");
const usd = Number(usdArg);
const pct = (x: number) => `${(x * 100).toFixed(2)}%`;

async function main(mint: Mint, usd: number) {
  const quotes = await quoteExit(mint, usd);
  if (quotes.kind === "ok") {
    const { probe, buy, sell } = quotes.legs;
    const sol = (lamports: bigint) => (Number(lamports) / 1e9).toFixed(6);
    console.log(`SOL/USD ${quotes.solUsd.toFixed(2)}`);
    for (const [name, q, unit] of [
      ["probe", probe, "SOL→token"],
      ["buy", buy, "SOL→token"],
      ["sell", sell, "token→SOL"],
    ] as const) {
      console.log(
        `${name.padEnd(5)} ${unit}  in=${q.inAmount}  out=${q.outAmount}  route=${q.route.join(" > ")}`,
      );
    }
    console.log(`paid ${sol(buy.inAmount)} SOL, sell returns ${sol(sell.outAmount)} SOL`);
  }

  const check = toExitCheck(usd, quotes, null);
  if (check.kind === "ok") {
    console.log(
      `buying $${usd} pushes the price up ${pct(check.entryImpact)}; ` +
        `if it settles back to today's level, selling loses another ${pct(check.exitImpact)}`,
    );
  }
  console.log(JSON.stringify(check, null, 2));
}

if (!mint || !Number.isFinite(usd) || usd <= 0) {
  console.error("usage: npm run exit <mint> <usd>");
  process.exit(1);
}
void main(mint, usd);
