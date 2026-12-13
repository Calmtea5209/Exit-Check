// Records raw CoinGecko responses into test/fixtures/cg for the unit tests.
// Run: npx tsx scripts/record-cg-fixtures.ts   (makes 9 Demo-key calls)
import { mkdirSync, writeFileSync } from "node:fs";

process.loadEnvFile(".env.local");
const key = process.env.COINGECKO_API_KEY;
if (!key) throw new Error("COINGECKO_API_KEY is not set in .env.local");

const BASE = "https://api.coingecko.com/api/v3/onchain";
const TOKENS = {
  teneo: "9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ",
  jup: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  bern: "CKfatsPMUf8SkiURsDXs7eK6GWb4Jsd6UDbs7twMCWxo",
};
const TENEO_POOL = "2drKgCaA216TyGHDqRMLQ9cKmw7q8BEUeUTPyKqhZScJ";

const fixtures: Record<string, string> = {
  "search-teneo": "/search/pools?query=teneo&network=solana",
  multi: `/networks/solana/tokens/multi/${Object.values(TOKENS).join(",")}`,
  "teneo-trades": `/networks/solana/pools/${TENEO_POOL}/trades`,
};
for (const [name, mint] of Object.entries(TOKENS)) {
  fixtures[`${name}-info`] = `/networks/solana/tokens/${mint}/info`;
  fixtures[`${name}-pools`] = `/networks/solana/tokens/${mint}/pools`;
}

const dir = "test/fixtures/cg";

async function main(key: string) {
  mkdirSync(dir, { recursive: true });
  for (const [name, path] of Object.entries(fixtures)) {
    const res = await fetch(BASE + path, {
      headers: { accept: "application/json", "x-cg-demo-api-key": key },
    });
    const body = await res.text();
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    if (body.includes(key))
      throw new Error(`${name}: response contains the key`);
    writeFileSync(
      `${dir}/${name}.json`,
      JSON.stringify(JSON.parse(body), null, 1) + "\n",
    );
    console.log(`${name}: ${body.length} bytes`);
  }
}

void main(key);
