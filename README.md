# Exit Check

See what you would get back from a Solana long-tail token before you buy it.

Exit Check quotes the buy and the sell at your size. Then it simulates the sell on Solana mainnet as a real holder of the token. You see what a sale returns, not what a dashboard says the position is worth.

[Live demo](https://exit-check-gules.vercel.app) · [2-minute video](VIDEO_URL)

Try it on the live site. Each page runs a fresh scan, so its numbers differ from the ones in this README.

- [The trader wallet below](https://exit-check-gules.vercel.app/w/5JTAL2eenHvPTCjS2FXkWTTCj1PZw3rViZrqeiFD3XDi): CoinGecko value against what a sale returns
- [TENEO at $1,000](https://exit-check-gules.vercel.app/t/9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ?usd=1000): high exit risk
- [JUP at $5,000](https://exit-check-gules.vercel.app/t/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN?usd=5000): exit looks clear
- [A frozen PYUSD account](https://exit-check-gules.vercel.app/w/DJRmhVBQ5UBDzHk2X3imBb4TwevZWVfG8T4FCjbyhLcY): the sell reverts on mainnet
- [Search "TENEO"](https://exit-check-gules.vercel.app/search?q=TENEO): 19 tokens share the name

![Wallet page for 5JTA…3XDi. CoinGecko values its 35 positions at $408,468. A simulated mainnet sale of the 5 largest returns $2,405.](docs/screenshots/wallet-page.png)

## The problem in two numbers

**Volume is not depth.** At 06:36 UTC on 2026-12-13, the pools of [TENEO (`9TgE…PCZZ`)](https://exit-check-gules.vercel.app/t/9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ?usd=1000) held $59.7k. By 14:25 UTC they held 6 cents. CoinGecko still showed $8.2M of 24-hour volume and a price of $0.00017. A real holder selling $1,000 of TENEO at that price receives 0.00027 SOL in a mainnet simulation, about 2 cents.

**A price is not an exit.** At 14:25 UTC on 2026-12-13, the trader wallet `5JTAL2eenHvPTCjS2FXkWTTCj1PZw3rViZrqeiFD3XDi` held 35 positions that CoinGecko valued at $408,468. A simulated mainnet sale of the 5 largest returns 41.90 SOL, about $2,405. CoinGecko values those 5 at $404,351. Four of the 5 are named TENEO or TOWN and have almost no pool depth behind them. CoinGecko values the 4 at $401,694 combined, $392,213 of it the TENEO above. A simulated sale of all 4 returns about 3 cents.

## What it does

- **Token page.** Pick a size: $500, $1k, $5k, or $10k. Exit Check shows how far your buy pushes the price and what selling everything costs at today's price. It adds CoinGecko's market data and a mainnet simulation of a real holder who sells that amount.

  | TENEO at $1,000: high exit risk | JUP at $5,000: exit looks clear |
  |---|---|
  | ![TENEO token page at $1,000, 100.0% lost if price settles back](docs/screenshots/token-page-teneo-1000.png) | ![JUP token page at $5,000, 0.3% lost if price settles back](docs/screenshots/token-page-jup-5000.png) |

  Both screenshots were taken on 2026-12-13.

- **Wallet page.** Paste any wallet address. Exit Check lists every SPL and Token-2022 position, values each one with CoinGecko, and simulates a full sell of the 5 largest. It flags positions that CoinGecko prices but that do not sell at that price, such as this frozen PYUSD account.

  ![Wallet page for a frozen PYUSD account. The sell reverts on mainnet.](docs/screenshots/wallet-frozen-pyusd.png)

- **One search box.** Paste a token mint to open its token page. Paste a wallet address to open its wallet page. Type a name to see every token that uses that name, deepest pool first. On 2026-12-13, a search for "TENEO" returned 19 different mints.

  ![Search results for TENEO: 19 different tokens use this name](docs/screenshots/search-teneo.png)

## How it uses CoinGecko

All market data comes from the CoinGecko onchain API. A long-tail token usually trades only in DEX pools, so the useful facts live there. Exit Check reads the per-pool depth, the unique buyers and sellers, the top-10 holder share, and the honeypot field. Search matters because long-tail names collide.

All paths start with `https://api.coingecko.com/api/v3/onchain`.

| Endpoint | What Exit Check derives | Where it shows |
|---|---|---|
| `/networks/solana/tokens/{mint}/info` | Name, symbol, image, and decimals. Honeypot flag (`yes`, `no`, or unknown). Mint authority and freeze authority. Top-10 holder share. | Token page: verdict, **Market check** (top 10 holders, honeypot, authorities) |
| `/networks/solana/tokens/{mint}/pools` | Reserve, 24h volume, buys, sells, unique buyers, and unique sellers for each pool. Summed into total depth and turnover (volume ÷ depth). | Token page: **24h volume ÷ depth**, **Pool depth**, **Buyers / sellers 24h**, verdict rules |
| `/networks/solana/pools/{pool}/trades` | Recent buyers in the deepest pool. The 6 who bought the most are the candidate holders for the simulation. | Token page: mainnet simulation row and its holder link |
| `/networks/solana/tokens/multi/{mints}` | Price and total reserve for up to 30 mints per call | Wallet page: **CoinGecko value**, **Liquidity**. Search page: names and images |
| `/search/pools?query={q}&network=solana` | Every pool that matches a name, grouped into one row per mint and sorted by depth | Search page: "19 different tokens use this name" |

A token page costs 2 CoinGecko calls (`info` and `pools`), and the simulation adds 1 `trades` call. The client caches each response for 5 minutes. It also limits itself to 60 calls a minute, under the Demo plan's 100. Exit Check shows an unknown honeypot flag as "not rated", never as safe.

## How it uses Solana

Exit Check runs a real sell transaction against current mainnet state without signing or sending it. You need no wallet, and the app holds no keys.

1. **Find a real holder.** On the token page, Exit Check takes the 6 buyers who bought the most in the CoinGecko trades, so the holder can usually cover the size you picked. It reads their balances with `getTokenAccountsByOwner` and starts with the largest holder. If that holder cannot pay the fee, it tries the next one. On the wallet page, the holder is the address you pasted.
2. **Build the real swap.** Jupiter's `swap/v1/quote` prices the sale. Then `swap/v1/swap` builds an unsigned transaction with the holder as signer and fee payer. Exit Check checks that the fee payer is the holder.
3. **Simulate it on mainnet.** The node runs `simulateTransaction` with `sigVerify: false` and `replaceRecentBlockhash: true`.
4. **Read the result.** The SOL received is the change in the holder's native and wrapped SOL. A program error is `reverted`. An RPC or quote failure, or a holder who cannot pay the fee, is `unavailable`, so a network error never reads as "cannot sell".

Results measured on 2026-12-13:

- A real JUP holder selling $5,000 received 86.98 SOL in the simulation. Jupiter's quote was 86.97 SOL.
- A real TENEO holder selling $1,000 received 0.00027 SOL, after the token's pools emptied.
- A frozen PYUSD account's sell reverted with `AccountFrozen` (`Custom 17`). PYUSD is a Token-2022 mint.

Exit Check handles Token-2022 in three places. The wallet scan lists accounts of both token programs. The search box routes a Token-2022 mint to its token page. The simulation runs the token's own program, so a freeze or a transfer hook that blocks the sale makes the simulation fail.

## How the numbers are computed

The formulas are in [`src/domain/metrics.ts`](src/domain/metrics.ts). Amounts stay in raw token units and lamports until the final ratio. Each check takes 4 Jupiter quotes: SOL to USDC for the dollar price, a probe, the buy, and the sell.

| Metric | Definition | UI label |
|---|---|---|
| `mid` | Price from a SOL-to-token probe quote of about $10. The zero-impact reference. | Not shown |
| `entryImpact` | 1 − (tokens bought × `mid`) ÷ SOL paid | **Buy pushes price** |
| `exitImpact` | 1 − SOL received ÷ (tokens sold × `mid`), for a sale of every token the buy returned, at today's pool state | **Selling all costs** |
| `roundTripIfSettles` | 1 − (1 − `entryImpact`) × (1 − `exitImpact`) | **lost if price settles back** |
| `turnover` | 24h volume ÷ total reserve, over all pools | **24h volume ÷ depth** |

`roundTripIfSettles` is the cost if the price returns to today's level after your buy. It is not the cost of buying and selling at once. Impacts never use CoinGecko's displayed price, because a stale price can produce a negative impact.

**Why Exit Check does not trust Jupiter's `priceImpactPct`.** On 2026-12-13, Jupiter reported `priceImpactPct` as 0.00% for a sale of about 111 SOL of a thin token. Exit Check computes impact itself from the quoted amounts and `mid`.

The verdict comes from one rule table in [`src/domain/verdict.ts`](src/domain/verdict.ts):

| Verdict | Fires when |
|---|---|
| Red | Jupiter finds no sell route, CoinGecko flags a honeypot, or `roundTripIfSettles` > 15% |
| Amber | `roundTripIfSettles` from 3% to 15%, mint authority set, freeze authority set, turnover > 20×, or sellers ÷ buyers < 0.05 |
| Clear | None of the above |

A top-10 holder share above 50% shows as a warning but does not change the verdict.

On the wallet page, a position worth less than 0.5% of its token's total reserve shows as **Deep enough** and gets no quote. Up to 20 thinner positions get the full exit check. A position is **Priced, but not sellable at that price** when its simulated sale returns less than 10% of the CoinGecko value, or reverts.

## Architecture

```
browser ── Next.js server ─┬─ CoinGecko onchain API   market data, holders, search
                           ├─ Jupiter lite-api        quotes, unsigned swap transactions
                           └─ Solana RPC              token accounts, simulateTransaction
```

```
src/domain/   pure functions with unit tests: metrics, verdict, snapshot, holdings, simResult
src/server/   server-only clients: coingecko.ts, jupiter.ts, rpc.ts, simulate.ts, holdings.ts, exitCheck.ts
src/app/      pages /, /search, /t/[mint], /w/[addr]; routes /api/simulate, /api/holdings/[addr]
scripts/      command-line versions of each check
```

API keys stay on the server. The app connects no wallet and holds no private key. The **Sell on Jupiter** and **Open in Jupiter** buttons open jup.ag, where you trade with your own wallet.

Stack: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, zod for every external response, `@solana/web3.js` for transaction decoding, and Vitest.

Each client stays under its provider's limit:

| Service | Limit | Exit Check's setting |
|---|---|---|
| Jupiter lite-api, keyless | 100 requests per rolling 10 s (measured 2026-12-13) | 125 ms spacing, 15 s quote cache, backoff on HTTP 429 |
| CoinGecko, Demo plan | 100 calls a minute, 10,000 a month | 60 calls a minute, 5 min cache, backoff on HTTP 429 |
| Solana public RPC | 100 requests per 10 s per IP, 40 per 10 s for one method | 260 ms spacing (110 ms with Helius) |

## Run locally

You need Node.js 20.12 or later and a free CoinGecko Demo API key.

```sh
npm install
cp .env.example .env.local
npm run dev
```

Set these keys in `.env.local`:

| Key | Required | Use |
|---|---|---|
| `COINGECKO_API_KEY` | Yes | CoinGecko Demo key, sent as the `x-cg-demo-api-key` header |
| `HELIUS_API_KEY` | No | Uses the Helius mainnet RPC. Without it, the app uses the public Solana RPC. |

| Script | What it does |
|---|---|
| `npm run dev` | Starts the app at http://localhost:3000 |
| `npm run check` | Runs lint, typecheck, and unit tests |
| `npm run snap <mint>` | Prints the CoinGecko snapshot for a token |
| `npm run exit <mint> <usd>` | Prints the impacts and verdict at a size |
| `npm run sim <mint> <usd>` | Simulates a real recent buyer selling about `<usd>` on mainnet |
| `npm run holdings <wallet>` | Scans a wallet and simulates its 5 largest positions |

## Limitations

- Honeypot detection by simulation is verified only on a frozen account. No token that CoinGecko flags as a honeypot turned up. All 84 tokens scanned on 2026-12-13 returned `unknown`.
- The transfer-hook case is untested.
- Impacts and simulations are live, and they drift with the pools. A rerun gives different numbers from the ones in this README.
- The wallet page simulates only the 5 largest positions. It prices up to 120 mints.
- The token page needs a recent buyer who still holds the token and can pay the fee. Without one, it shows no simulation.
- Exit Check sees only the routes that Jupiter finds.
- Exit Check is not financial advice. It reports what a sale would return now. It does not predict prices.

## Attribution

[Data by CoinGecko API](https://www.coingecko.com/en/api). Quotes and swap transactions by Jupiter. Simulations run on Solana mainnet.
