# Exit Check 實作計畫

> **目標**：在 2026-12-15 23:59 UTC（台灣 12/16 07:59）前，把 Exit Check 交到 Superteam Earn Long Tail 黑客松的「交易／金融市場」賽道。
> **一句話**：買小幣之前，先知道你出不出得了場。
> **撰寫時間**：2026-12-13 05:20 UTC，距離截止約 66 小時。舊的 Graveyard 計畫保留在 `PLAN-graveyard.md`。

## 0. 這份計畫會做出什麼

一個公開網址的 Next.js 網站，加上公開的 GitHub repo，主要功能有四個：

1. **查詢**：貼上合約地址或代幣符號。符號搜尋會列出所有同名的幣（實測搜「TENEO」會回傳 3 個不同合約地址的池子），讓使用者自己選。
2. **代幣頁 `/t/[mint]?usd=5000`**：
   - **風險卡（CoinGecko 資料）**：
     - 周轉率：24 小時成交量除以池子深度。
     - 24 小時買家／賣家人數。
     - 所有池子的總深度。
     - honeypot 標記、mint／freeze 權限。
     - 前 10 大持有人占比、開發者持股。
   - **出場卡（Jupiter 報價）**：
     - 買入衝擊：買進這個金額時，價格被推高多少。
     - 以今天價格賣出的衝擊：把買到的代幣全部賣掉時，價格被壓低多少。
     - 兩者合計：價格回到今天水準時的來回成本。
   - **金額滑桿**：拖動就會即時重算。
   - **判定燈號**：綠、黃、紅，並附上一句理由。
3. **主網賣出模擬（Solana 的核心用途，不需要錢包）**：請 Jupiter 組出「把這個部位全部賣掉」的真實交易，再用 Solana RPC 的 `simulateTransaction`（`sigVerify:false`、`replaceRecentBlockhash:true`）在主網目前的狀態下模擬執行。畫面會顯示：
   - 賣不賣得出去。如果是 honeypot、被 freeze，或 Token-2022 transfer hook 擋下，模擬會直接失敗。
   - 實際拿回多少 SOL。
   - 消耗的 compute units。
   這比單純看報價更可信。
4. **持倉頁 `/w/[addr]`**：貼上任何錢包地址，掃描每個部位，依「現在全部賣掉要損失多少」排序，最大的幾個部位直接跑主網賣出模擬。
5. **真正要交易時**：提供「在 Jupiter 開啟」的深層連結（帶好代幣和建議的安全數量），讓使用者到 jup.ag 用自己的錢包交易。本產品不連接錢包，也不碰任何私鑰。

每個顯示資料的畫面都標示「Data by CoinGecko API」。API key 只放在伺服器端，`.env` 不進 git。

## 1. 已經驗證的事（2026-12-13 05:15 UTC，免 key 實測）

| 問題 | 結果 | 證據 |
|---|---|---|
| CoinGecko Demo key 可用的端點（2026-12-13 06:14 UTC 實測） | ping、token info、token pools、pool detail、pool trades（300 筆）、tokens multi、search pools、pool ohlcv 全部回 200。只有 top_holders 回 401（限 Analyst 方案），本計畫不需要它 | 實測腳本，key 未印出 |
| Helius key | getHealth 回 ok | 同上 |
| Jupiter 報價需不需要 key | `lite-api.jup.ag/swap/v1/quote` 和 `ultra/v1/order` 免 key 都回 200 | `scratchpad/ec/` 的 curl 實測 |
| Jupiter 會不會直接給價格衝擊 | 會，有 `priceImpactPct` 欄位（TENEO 買 0.1 SOL 時是 0.92%） | 同上 |
| CoinGecko onchain pool 欄位 | `reserve_in_usd`、`volume_usd.h24`、`transactions.h24.{buys,sells,buyers,sellers,unique_traders}` | `scratchpad/ec/search.json` |
| token info 有哪些風控欄位 | `is_honeypot`（yes/no/unknown）、`gt_score`、`mint_authority`、`freeze_authority`、`holders.distribution_percentage.top_10`、`developer_holding_percentage` | `scratchpad/ec/info.json` |
| 同名代幣的問題 | 搜「TENEO」得到 3 個不同 mint，reserve 分別是 $59k、$1.6k、$0.04 | `scratchpad/ec/search.json` |
| TENEO 周轉率 | 24 小時成交量 $7.48M ÷ reserve $56k = 133 倍，兩個 agent 各自量到的結果一致 | `debate2/m/autopsy.out` |
| **不用錢包能不能模擬真實賣出** | **可以。**拿 TENEO 一個真實持有者，請 Jupiter `swap/v1/swap` 組出「全部賣掉」的交易，在公開 RPC 上 `simulateTransaction`，結果 err=None、SOL 增加 111.0097，Jupiter 報價是 111.003 SOL | `scratchpad/ec/simsell.py` |
| Jupiter 的 `priceImpactPct` 可不可信 | **不可信。**上面那筆約 111 SOL 的賣單，它回報的衝擊是 0.00%，所以衝擊一律自己用 mid 計算 | 同上 |

## 2. 核心資料形狀

全部放在 `src/domain/types.ts`，由 PR0 建立。之後的 PR 只追加欄位，不改名。

```ts
type Mint = string & { __brand: 'Mint' };          // 一律以 mint 為 key，從不以 symbol 為 key

type PoolStat = {
  address: string; dex: string;
  reserveUsd: number; vol24Usd: number;
  buys24: number; sells24: number; buyers24: number; sellers24: number;
};

type TokenSnapshot = {                              // 來源：CoinGecko onchain token info + token pools
  mint: Mint; symbol: string; name: string; image?: string; decimals: number;
  priceUsd: number | null;
  pools: PoolStat[];                                // 依 reserve 排序
  totalReserveUsd: number; vol24Usd: number;
  turnover: number;                                 // vol24Usd / totalReserveUsd
  honeypot: 'yes' | 'no' | 'unknown';
  mintAuthority: boolean; freezeAuthority: boolean;
  top10Pct: number | null; devHoldingPct: number | null;
  gtScore: number | null;
  fetchedAt: number;
};

type Quote = { inAmount: bigint; outAmount: bigint; priceImpactPct: number; route: string[] };

type ExitCheck =                                     // 純函式由 snapshot + 報價算出
  | { kind: 'ok'; usd: number; entryImpact: number; exitImpact: number; roundTripIfSettles: number;
      maxSafeUsd: number | null; verdict: Verdict; reasons: Reason[] }
  | { kind: 'no_route'; usd: number; reasons: Reason[] }     // Jupiter 明確回傳沒有路徑
  | { kind: 'quote_error'; usd: number; message: string };   // 限流、逾時等錯誤，**絕不**當成「沒有路徑」

type Verdict = 'green' | 'amber' | 'red';
type Reason =
  | { code: 'honeypot' } | { code: 'mint_authority' } | { code: 'freeze_authority' }
  | { code: 'volume_not_depth'; turnover: number }          // turnover > 20
  | { code: 'one_sided'; buyers: number; sellers: number }  // sellers/buyers < 0.05
  | { code: 'concentrated'; top10Pct: number }              // > 50
  | { code: 'exit_cost'; pct: number };

type Position = { mint: Mint; amountRaw: bigint; valueUsd: number | null; exit: ExitCheck | null; sim: SellSim | null };

type SellSim =                                        // 主網模擬「把這個 owner 的部位全部賣掉」
  | { kind: 'ok'; solOut: number; quotedSolOut: number; computeUnits: number; simulatedAt: number }
  | { kind: 'reverted'; error: string; logsTail: string[] }   // 交易本身失敗：可能是 honeypot、凍結或 transfer hook
  | { kind: 'unavailable'; reason: 'no_route' | 'rpc_error' | 'quote_error' };
```

### 指標定義（避免第五輪批評指出的錯誤標籤）

- `mid`：用 Jupiter 報 $10 的小額報價推算出的單價，作為「零衝擊價」。CoinGecko 的 `priceUsd` 只拿來顯示，不拿來算衝擊，避免報價延遲導致算出負衝擊。
- `entryImpact = 1 − (買到的代幣數 × mid) / 投入的 USD`
- `exitImpact = 1 − 賣出拿回的 USD / (持有代幣數 × mid)`，以**目前的池子狀態**計算。
- `roundTripIfSettles = 1 − (1 − entryImpact)(1 − exitImpact)`。UI 上一律寫成「買入推高 X%；若價格回到今天水準，賣出再損失 Y%」。**不寫「來回成本 26.7%」**，因為真的立刻買了就賣，只會損失約 2–3% 的手續費。
- `maxSafeUsd`：用二分搜尋找出 `exitImpact ≤ 2%` 的最大金額，最多 6 次報價，屬於 stretch。
- 判定燈號用對照表實作，不寫成散落的 if，閾值集中放在 `src/domain/verdict.ts`：
  - 紅：honeypot 為 yes、沒有路徑，或來回成本 > 15%。
  - 黃：來回成本 3–15%，或出現任何一個 `Reason`。
  - 綠：其餘情況。

## 3. 架構

```
Next.js 15 (App Router, TS strict, Tailwind) on Vercel
├─ src/domain/      純函式：metrics.ts、verdict.ts、types.ts ← 全部有單元測試
├─ src/server/      只在伺服器端執行
│   ├─ coingecko.ts  唯一的 CoinGecko client（Pro 和免費共用，限速、重試、快取 60 秒）
│   ├─ jupiter.ts    報價 client（限速、快取 15 秒，key 為 mint+方向+金額）＋為指定 owner 組 swap 交易
│   ├─ simulate.ts   simulateTransaction（sigVerify:false、replaceRecentBlockhash:true）→ SellSim
│   └─ holdings.ts   用 RPC getTokenAccountsByOwner（SPL 和 Token-2022）列出持倉
├─ src/app/api/     /api/token/[mint]、/api/exit?mint&usd、/api/search?q、/api/holdings/[addr]、/api/simulate
└─ src/app/         /  /t/[mint]  /w/[addr]
```

設計決定：

- **不需要錢包、鏈上程式或私鑰。**Solana 的角色是「主網賣出模擬」：用真實交易在主網目前的狀態下試跑，所以結果比任何報價或儀表板都可信，也能直接抓出賣不掉的幣。開發者不需要錢包，使用者也不需要連接錢包。真的要交易時，用深層連結交給 jup.ag 處理。
- **模擬一定要指定一個真的持有該代幣的 owner。**持倉頁的 owner 就是使用者貼上的地址。代幣頁會從 CoinGecko 的 `/pools/{pool}/trades` 挑一個近期買家，確認他仍有持倉後，以他為 owner 模擬「賣出這個金額」，畫面上標示「以鏈上真實持有者的狀態模擬」。
- **模擬一定用 `replaceRecentBlockhash:true` 和 `sigVerify:false`**，所以不需要簽名、不會廣播，也不花任何錢。
- **報價會限速。**Jupiter 免 key 的速率限制大約是每秒 1 次（推估，PR2 會實測）。所以代幣頁預設只報兩筆：使用者選的金額買入一次、賣出一次。滑桿停止拖動 300ms 後才重新報價。尺寸曲線和 `maxSafeUsd` 列為 stretch。
- **持倉頁會先篩選再報價。**如果部位價值不到池子深度的 0.5%，就直接標示「衝擊 < 1%」不去報價。只有流動性薄的部位才實際報價，避免把配額耗光。
- **Swap API 選擇。**以 `swap/v1/quote` 加上 `swap/v1/swap` 為主，`ultra/v1/order` 加上 `execute` 為備案。PR2 的第一小時兩條路都要實測。

## 4. 時程與 PR 依賴圖

```
PR0 scaffold ──┬─> PR1 CoinGecko + snapshot ──┬─> PR3 代幣頁 UI ──┐
               │                              ├─> PR4 搜尋與消歧  ├─> PR7 部署+demo+提交
               └─> PR2 Jupiter + metrics ─────┼─> PR5 主網賣出模擬 ┤
                                              └─> PR6 持倉頁 ─────┘
```

| PR | 內容 | 依賴 | 預估 | 需要你審核 |
|---|---|---|---|---|
| PR0 | Scaffold、型別、env、Attribution | 你提供的 CoinGecko Demo key（沒有也能先用 GeckoTerminal 開工） | 2h | |
| PR1 | CoinGecko client + TokenSnapshot | PR0 | 4h | |
| PR2 | Jupiter client + 指標計算 + 燈號 | PR0 | 4h | |
| PR3 | 代幣頁（風險卡、出場卡、滑桿） | PR1、PR2 | 8h | ✅ |
| PR4 | 首頁搜尋與同名代幣消歧 | PR1 | 2h | ✅ |
| PR5 | 主網賣出模擬 + Jupiter 深層連結 | PR2、PR3 | 5h | ✅ |
| PR6 | 持倉頁 | PR1、PR2 | 5h | ✅ |
| PR7 | 部署、README、demo 影片、提交 | 全部 | 6h | ✅ |

關鍵路徑是 PR0 → PR2 → PR3 → PR5 → PR7，約 25 小時。開兩條平行工作線的話，總牆鐘時間約 30 小時，保留約 36 小時的緩衝。

**Stretch，依優先順序**（前面的 PR 都完成才做）：
1. `maxSafeUsd` 和出場成本對金額的曲線圖。
2. 分享卡：用 `@vercel/og` 產生「TENEO：成交量是深度的 133 倍」這類圖片。
3. 手機版面最佳化（Seeker 的瀏覽器也能用）。
4. 分批出場「計畫」：一定要附上「前提是持續有買盤」的警語。

### 平行化檢查（throughput checkpoint）

- **必須先做的步驟**：PR0。CoinGecko Demo key 不擋開工，沒有時先用 GeckoTerminal 免 key API。
- **可以平行的工作線**：PR1（`src/server/coingecko.ts`）和 PR2（`src/server/jupiter.ts`、`src/domain/metrics.ts`、`src/domain/verdict.ts`）修改的檔案互不重疊。
- **共享的可變狀態**：只有 `src/domain/types.ts`。PR0 先定好，之後只追加欄位。
- **最小的安全拆分**：PR0 之後開兩個 worker，各自用獨立的 worktree 平行做 PR1 和 PR2。UI 相關的 PR3 到 PR6 由同一個 worker 依序做，確保視覺風格一致。

## 5. 各 PR 細節

### PR0：Scaffold
- [ ] 依賴：`COINGECKO_API_KEY` 用**免費 Demo key**（黑客松的免費 Analyst 申請已關閉）：每月 10k 次、每分鐘 100 次，header 是 `x-cg-demo-api-key`，base URL 是 `https://api.coingecko.com/api/v3/onchain/...`。`HELIUS_API_KEY` 可以不提供，沒有時改用公開 RPC。
- [ ] 檔案：`package.json`、`src/domain/types.ts`、`src/env.ts`（zod）、`src/components/Attribution.tsx`、`.env.example`、`.gitignore`、`vitest.config.ts`
- [ ] 改動：`git init`；建立 Next.js 15、TypeScript strict、Tailwind、`@solana/web3.js`（只用來做 RPC 和交易反序列化，不需要 wallet-adapter）、vitest；加上 `npm run check`（lint、typecheck、test）
- [ ] 完成後看到：首頁可以輸入合約地址，頁尾顯示 Attribution
- [ ] 驗證：`npm run check` 通過；`git grep -iE "api[_-]?key|secret"` 只出現在 `.env.example`；用 `run` skill 截圖首頁

### PR1：CoinGecko client + TokenSnapshot
- [ ] 依賴：PR0
- [ ] 檔案：`src/server/coingecko.ts`、`src/domain/snapshot.ts`、`src/domain/snapshot.test.ts`、`test/fixtures/cg/*.json`
- [ ] 改動：
  - client 開放這幾個方法：`tokenInfo(mint)`、`tokenPools(mint)`、`tokensMulti(mints[])`、`searchPools(q)`。
  - token bucket 限速（Demo 方案 100/min，保守設 60/min），429 時指數退避。
  - **每月 10k 次的配額要省著用**：快取放寬到 5 分鐘，並記錄每日呼叫次數。超過 300 次/天就在後台警告。如果 Demo key 的某個端點回 401/403（例如 trades），就退回免 key 的 GeckoTerminal API（`api.geckoterminal.com/api/v2`，資料相同），畫面上一樣標示 Data by CoinGecko API。
  - 記憶體快取，有效 60 秒。
  - `snapshot.ts` 是純函式，把原始 JSON 轉成 `TokenSnapshot`，在邊界就解析和驗證外部資料，內部不再做防禦性檢查。
- [ ] 完成後看到：`npm run snap <mint>` 印出 TokenSnapshot
- [ ] 驗證：
  - 單元測試：用錄下的 TENEO、FUNNY 和一個大型代幣（例如 JUP）fixtures，檢查 turnover、buyers 和 sellers 的計算。
  - 實測：TENEO 的 turnover 和 GeckoTerminal 網頁上的數字誤差在 10% 以內。

### PR2：Jupiter client + 指標計算 + 燈號
- [ ] 依賴：PR0
- [ ] 檔案：`src/server/jupiter.ts`、`src/domain/metrics.ts`、`src/domain/verdict.ts`、對應的 `*.test.ts`
- [ ] 改動：
  - `quote(inMint, outMint, amount)`：快取 15 秒，限速每秒 1 次（數值依實測調整）。
  - 錯誤分成 `no_route` 和 `quote_error` 兩類，不混為一談。
  - `metrics.ts` 依第 2 節的公式計算，`verdict.ts` 是對照表。
- [ ] 完成後看到：`npm run exit <mint> <usd>` 印出 ExitCheck
- [ ] 驗證：
  - 單元測試：用固定的報價 fixtures 測公式；測燈號對照表的每一列；測報價錯誤時不會被標成沒有路徑。
  - 實測：對 3 個代幣用 $1k 跑一次，和 jup.ag 網頁上的報價比對，衝擊數字誤差在 1 個百分點以內。
  - **效能**：連續 20 次報價，量出實際的限速和 429 發生率，寫進 README，並決定滑桿的 debounce 秒數。

### PR3：代幣頁（需要你審核）
- [ ] 依賴：PR1、PR2
- [ ] 檔案：`src/app/t/[mint]/page.tsx`、`src/app/t/[mint]/components/{RiskCard,ExitCard,SizeSlider,Verdict}.tsx`、`src/app/api/token/[mint]/route.ts`、`src/app/api/exit/route.ts`
- [ ] 改動：
  - 先用伺服器端渲染顯示風險卡，因為只靠 CoinGecko 資料，速度最快。
  - 出場卡的報價跑完後再補上，等待期間顯示 skeleton。
  - 金額滑桿從 $100 到 $50k，採對數刻度。
  - 燈號附上一句人話理由，例如「成交量是池子深度的 133 倍，成交量不代表你賣得掉。」
  - 每張卡都附上 Attribution。
- [ ] 完成後看到：打開 `/t/<TENEO mint>?usd=5000`，3 秒內看到風險卡，再 3 秒內看到出場卡
- [ ] 驗證：
  - 用 `run` skill 截圖 TENEO（紅）、一個中型幣（黃）和 JUP（綠）這三種狀態。
  - 拖動滑桿時，數字更新不會閃爍。
  - **合併前要等你審核**。

### PR4：搜尋與同名代幣消歧（需要你審核）
- [ ] 依賴：PR1
- [ ] 檔案：`src/app/page.tsx`、`src/app/api/search/route.ts`
- [ ] 改動：
  - 輸入合約地址就直接跳到代幣頁。
  - 輸入代幣符號時，列出所有同名的 mint，附上 reserve、池子建立日期和 honeypot 標記，依 reserve 排序。
  - 提醒使用者「同名的幣有 N 個，請確認合約地址」。
- [ ] 驗證：搜尋「TENEO」會顯示 3 個結果，深度最大的排第一；用 `run` skill 截圖。

### PR5：主網賣出模擬 + Jupiter 深層連結（需要你審核）
- [ ] 依賴：PR2、PR3
- [ ] 檔案：`src/server/jupiter.ts`（新增 `buildSwapFor(owner, quote)`）、`src/server/simulate.ts`、`src/domain/simResult.ts`、`src/app/api/simulate/route.ts`、`src/app/t/[mint]/components/SimCard.tsx`
- [ ] 改動：
  - `simulate.ts` 依序做四件事：
    1. 為指定的 owner 取得 Jupiter 報價和 swap 交易。
    2. 讀取 owner 的 SOL 餘額。
    3. 呼叫 `simulateTransaction`（`sigVerify:false`、`replaceRecentBlockhash:true`，並在 `accounts` 帶入 owner）。
    4. 比較模擬前後的 lamports，算出 `solOut`，整理成 `SellSim`。
  - 交易失敗（`err` 不是 null）時歸類為 `reverted`，附上最後 3 行 log。RPC 或報價本身出錯時歸類為 `unavailable`。**兩者不能混在一起**，否則會把網路錯誤誤判成 honeypot。
  - 代幣頁的 owner 用 CoinGecko trades 裡近期仍有持倉的買家。持倉頁的 owner 就是使用者貼上的地址。
  - 「在 Jupiter 開啟」按鈕：`https://jup.ag/swap/<mint>-SOL`，附上建議的安全數量。
- [ ] 完成後看到：代幣頁出現「主網模擬：以真實持有者的狀態全部賣出 → 拿回 X SOL（報價 Y SOL）」，或「模擬失敗：這個幣目前賣不掉」
- [ ] 驗證：
  - 單元測試：用錄下的 simulate 回應 fixtures，涵蓋成功、交易失敗、RPC 錯誤三種情況，檢查分類是否正確。
  - 實測：TENEO 和 2 個其他代幣，`solOut` 和報價的 `outAmount` 誤差在 2% 以內（`simsell.py` 已經實測過一次 TENEO）。
  - 實測：找 1 個 `is_honeypot: yes` 或已知賣不掉的代幣，確認模擬回傳 `reverted`。找不到的話就在 README 標示「尚未在真實 honeypot 上驗證」。
  - 合併前要等你審核。

### PR6：持倉頁（需要你審核）
- [ ] 依賴：PR1、PR2
- [ ] 檔案：`src/server/holdings.ts`、`src/app/w/[addr]/page.tsx`、`src/app/api/holdings/[addr]/route.ts`
- [ ] 改動：
  - 用 RPC 列出 SPL 和 Token-2022 的持倉，再用 `tokensMulti` 一次估完價值。
  - 先篩選：部位價值不到 reserve 的 0.5% 時，直接標示「< 1%」。
  - 只對流動性薄的部位實際報價，結果用串流逐筆顯示。
  - 依「全部賣掉的損失（USD）」排序，每列都可以點進代幣頁。
  - 價值最高的前 5 個部位，以使用者貼上的地址當 owner，跑主網賣出模擬（PR5）。
- [ ] 驗證：
  - 用一個公開的活躍交易者錢包測試：清單完整（和 Solscan 的代幣數量比對），流動性薄的部位排在最前面。
  - 效能：一個有 50 個部位的錢包，冷快取時 60 秒內全部完成。

### PR7：部署、README、demo、提交（需要你審核）
- [ ] 依賴：全部
- [ ] 改動：
  - 部署到 Vercel，環境變數只設在 Vercel 上。
  - README 包含：一句話價值、指標定義（照抄第 2 節）、用到的 CoinGecko 端點、實測數據、已知限制（例如報價會即時變動、燈號只是資訊不是投資建議）。
- [ ] demo 腳本（3 分鐘）：
  - 0:00 開場：「成交量騙了你。」
  - 0:20 貼上 TENEO $5k：成交量是深度的 133 倍，買入推高 X%，賣出再損失 Y%，亮紅燈。
  - 1:10 貼上 JUP 當對照：衝擊低於 1%，亮綠燈。
  - 1:40 示範同名消歧：搜尋 TENEO 出現 3 個結果。
  - 2:00 主網模擬：以一個真實持有者的狀態「全部賣掉」，螢幕上顯示真實會拿回的 SOL，不花一毛錢、不需要錢包。
  - 2:30 持倉頁：貼上一個公開的交易者地址，賣不掉的部位排在最前面。
  - 2:50 收尾。
- [ ] 驗證：
  - 用無痕視窗打開公開網址跑完整個 demo 流程。
  - 執行 `git log -p | grep -iE "api[_-]?key"`，確認沒有任何 key 外洩。
  - 影片前一小時重新抓一次 demo 用的數字，因為即時數據會變。
- [ ] 在 Superteam Earn 送出，賽道選「交易／金融市場」。

## 6. 還沒證實的事

- **Jupiter 免 key 的實際限速**：PR2 實測，結果會決定滑桿的反應速度和持倉頁要掃多久。
- **`swap/v1/swap` 和 Ultra 哪一條比較穩**：PR2 和 PR5 實測。辯論中 agent 提到 Ultra 已被棄用，但今天實測仍然回 200。模擬用的是 `swap/v1/swap`，已經實測可行。
- **模擬能不能抓到真的 honeypot**：原理上，賣出交易失敗就代表賣不掉，但還沒在真實的 honeypot 上測過。PR5 會找一個來驗證。
- **公開 RPC 的模擬限速**：PR5 和 PR6 實測。如果太慢，就改用 Helius 免費方案。
- **honeypot 標記的覆蓋率**：TENEO 回傳的是 `unknown`。如果大多數幣都是 unknown，UI 就降級成「CoinGecko 未判定」，不能把 unknown 當成安全。
- **評審會不會覺得「只是包了一層 Jupiter」**：無法用測試解決。對策是第一屏放 CoinGecko 獨有的數字，例如周轉率、買賣家人數、總深度和 honeypot。
