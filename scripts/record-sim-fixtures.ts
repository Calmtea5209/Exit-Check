// Records real Jupiter swap builds and simulateTransaction replies into
// test/fixtures/sim for the simulate tests.
// Run: npx tsx scripts/record-sim-fixtures.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Keypair } from "@solana/web3.js";

process.loadEnvFile(".env.local");
const key = process.env.HELIUS_API_KEY;
if (!key) throw new Error("HELIUS_API_KEY is not set in .env.local");
const RPC = `https://mainnet.helius-rpc.com/?api-key=${key}`;
const JUP = "https://lite-api.jup.ag/swap/v1";
const SOL = "So11111111111111111111111111111111111111112";
const TENEO = "9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ";
const JUP_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
// Holds a large wSOL balance, which the unwrap folds into native SOL.
const WSOL_HOLDER = "MfDuWeqSHEqTFVYZ7LoexgAK9dxk7cy4DFJWjWMGVWa";
// PYUSD accounts the issuer froze, found 2026-12-13 with getProgramAccounts
// (Token-2022, state byte = frozen). The first owner has SOL for the fee;
// the second has too little to open the temporary wSOL account.
const PYUSD = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo";
const FROZEN_OWNER = "DJRmhVBQ5UBDzHk2X3imBb4TwevZWVfG8T4FCjbyhLcY";
const FROZEN_LOW_SOL_OWNER = "BrCQdDvxMXcUgZVy9nQyWeT7Vo16HQzazTCsWwo9HpdS";
const dir = "test/fixtures/sim";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function post(url: string, body: unknown): Promise<unknown> {
  await sleep(700);
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

const rpc = (method: string, params: unknown[]) =>
  post(RPC, { jsonrpc: "2.0", id: 1, method, params }) as Promise<{
    result?: { value: Record<string, unknown> & { err: unknown } };
    error?: unknown;
  }>;

async function balance(owner: string, mint: string): Promise<bigint> {
  const r = (await rpc("getTokenAccountsByOwner", [owner, { mint }, { encoding: "jsonParsed" }])) as unknown as {
    result: { value: { account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } } }[] };
  };
  return r.result.value.reduce((s, v) => s + BigInt(v.account.data.parsed.info.tokenAmount.amount), BigInt(0));
}

async function quote(mint: string, amount: bigint): Promise<Record<string, unknown>> {
  await sleep(700);
  const params = new URLSearchParams({ inputMint: mint, outputMint: SOL, amount: String(amount), slippageBps: "500" });
  return (await fetch(`${JUP}/quote?${params}`)).json();
}

async function swapTx(owner: string, quoteResponse: unknown): Promise<string> {
  const r = (await post(`${JUP}/swap`, {
    quoteResponse,
    userPublicKey: owner,
    wrapAndUnwrapSol: true,
    dynamicComputeUnitLimit: true,
  })) as { swapTransaction?: string };
  if (!r.swapTransaction) throw new Error(`no swap transaction: ${JSON.stringify(r).slice(0, 200)}`);
  return r.swapTransaction;
}

const simulate = (tx: string) =>
  rpc("simulateTransaction", [tx, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true }]);

// Keeps the fields the client reads; drops account data and inner instructions.
function trim(reply: Awaited<ReturnType<typeof rpc>>) {
  if (!reply.result) return reply;
  const v = reply.result.value;
  const keep = ["err", "logs", "unitsConsumed", "preBalances", "postBalances", "preTokenBalances", "postTokenBalances"];
  return { jsonrpc: "2.0", id: 1, result: { ...reply.result, value: Object.fromEntries(keep.map((k) => [k, v[k]])) } };
}

function save(name: string, body: unknown) {
  const text = JSON.stringify(body, null, 1) + "\n";
  if (text.includes(key as string)) throw new Error(`${name}: contains the key`);
  writeFileSync(`${dir}/${name}.json`, text);
  console.log(`${name}: ${text.length} bytes`);
}

async function main() {
  mkdirSync(dir, { recursive: true });
  // A real recent TENEO buyer that still holds, from the recorded trades.
  const trades = JSON.parse(readFileSync("test/fixtures/cg/teneo-trades.json", "utf8")) as {
    data: { attributes: { tx_from_address: string; to_token_address: string } }[];
  };
  const buyers = [
    ...new Set(trades.data.filter((t) => t.attributes.to_token_address === TENEO).map((t) => t.attributes.tx_from_address)),
  ];
  let holder = "";
  let held = BigInt(0);
  for (const b of buyers.slice(0, 6)) {
    const amount = await balance(b, TENEO);
    if (amount > held) [holder, held] = [b, amount];
  }
  console.log(`holder ${holder} holds ${held}`);
  save("token-accounts-holder", await rpc("getTokenAccountsByOwner", [holder, { mint: TENEO }, { encoding: "jsonParsed" }]));
  save("token-accounts-empty", await rpc("getTokenAccountsByOwner", [Keypair.generate().publicKey.toBase58(), { mint: TENEO }, { encoding: "jsonParsed" }]));

  const sellQuote = await quote(TENEO, held / BigInt(10));
  save("quote-teneo-sell", sellQuote);
  const tx = await swapTx(holder, sellQuote);
  save("swap-teneo", { swapTransaction: tx, owner: holder });
  save("sim-ok-teneo", trim(await simulate(tx)));

  const jupQuote = await quote(JUP_MINT, BigInt(1_000_000_000));
  save("sim-ok-wsol-holder", { owner: WSOL_HOLDER, quotedLamports: jupQuote.outAmount, reply: trim(await simulate(await swapTx(WSOL_HOLDER, jupQuote))) });

  // Selling twice the balance: the token program refuses, a genuine revert.
  save("sim-reverted-oversell", trim(await simulate(await swapTx(holder, await quote(TENEO, held * BigInt(2))))));

  // A fresh address has no SOL account at all, so it cannot pay the fee.
  save("sim-unfunded", trim(await simulate(await swapTx(Keypair.generate().publicKey.toBase58(), sellQuote))));

  save("rpc-error-bad-tx", await simulate("AAAA"));

  for (const [name, owner] of [["sim-reverted-frozen", FROZEN_OWNER], ["sim-unfunded-rent", FROZEN_LOW_SOL_OWNER]]) {
    const tx = await swapTx(owner, await quote(PYUSD, await balance(owner, PYUSD)));
    save(name, { owner, swapTransaction: tx, reply: trim(await simulate(tx)) });
  }
}

void main();
