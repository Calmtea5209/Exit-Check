# Graveyard 實作計畫

> 目標：在 2026-12-15 23:59 UTC（台灣 12/16 07:59）前，把 Graveyard 交到 Superteam Earn 的 Long Tail 黑客松。
> Graveyard 讓使用者看到自己 2026 年交易過的幣在賣出後怎麼走，再用一次錢包授權把死幣賣給協議買家，同時燒毀、關閉帳戶、退回押金，最後匯出報稅 CSV。
> 撰寫時間：2026-12-13 03:30 UTC，距離截止約 68 小時。

## 0. 這份計畫會做出什麼

一個公開網址的 Next.js 網站，加上一個公開的 GitHub repo。使用者流程如下：

1. 連接錢包，或貼上錢包地址只看不賣。
2. **Wrapped**：年度回顧，包含最佳和最差交易、賣飛成本、死幣數量。
3. **Death certificates**：每顆死幣一張死亡證明。
4. **Bury**：勾選死幣，確認畫面逐行列出押金、手續費和收購價，錢包授權一次，結果可以在 Solscan 查到。
5. **Export**：匯出 Form 8949 格式的 CSV，每列都附交易 hash；另外提供 Koinly 修正清單（beta）。

每個顯示資料的畫面都標示「Data by CoinGecko API」。所有 API key 只放在伺服器端，`.env` 不進 git，因為洩漏 key 會被取消資格。

## 1. 核心資料形狀（先定這個，其他程式才好寫）

全部放在 `src/domain/types.ts`，由 PR0 建立。之後的 PR 只能新增欄位，不能改名。

```ts
type Mint = string & { __brand: 'Mint' };
type Sig  = string & { __brand: 'Sig' };

// 從鏈上交易解析出的原始事件（balance-delta 法，不依賴特定 DEX）
type WalletEvent =
  | { kind: 'swap';     sig: Sig; slot: number; time: number; mint: Mint; qty: number; quote: { asset: 'SOL'|'USDC'|'USDT'; amount: number } }
  | { kind: 'transfer'; sig: Sig; slot: number; time: number; mint: Mint; qty: number }   // qty>0 轉入（含空投），qty<0 轉出
  | { kind: 'graveyard_sale'; sig: Sig; slot: number; time: number; mint: Mint; qty: number; bidLamports: number };

type PriceSource = 'tx_fill' | 'cg_minute_ohlcv' | 'cg_hour_ohlcv' | 'none';

type Lot      = { mint: Mint; acquiredAt: number; qty: number; costUsd: number | null; source: 'swap'|'transfer_in'; priceSource: PriceSource; sig: Sig };
type Disposal = { mint: Mint; disposedAt: number; qty: number; proceedsUsd: number; kind: 'swap_out'|'graveyard_sale'; sig: Sig };
type Realized = { lot: Lot; disposal: Disposal; qty: number; gainUsd: number | null };   // FIFO 配對結果

type TokenStatus = 'alive' | 'illiquid' | 'dead';
type TokenFate = {
  mint: Mint; symbol: string; name: string; image?: string;
  status: TokenStatus;
  diedAt: number | null;          // 最後一根成交量 > 門檻的 K 線時間
  peakAfterSale: number | null;   // 使用者最後一次賣出後的最高價
  priceNow: number | null;
  liquidityNowUsd: number;        // 所有池子 reserve_in_usd 加總
  pools: { address: string; dex: string; createdAt: number }[];
};

type Rejection = 'transfer_hook' | 'transfer_fee' | 'non_transferable' | 'default_frozen'
               | 'confidential' | 'account_frozen' | 'zero_balance';
type BuryCandidate =
  | { eligible: true;  mint: Mint; tokenAccount: string; program: 'spl'|'token2022'; amountRaw: bigint; decimals: number; rentLamports: number; liveRouteUsd: number | null }
  | { eligible: false; mint: Mint; tokenAccount: string; reason: Rejection };

type BuryPlan = {
  lots: Extract<BuryCandidate, { eligible: true }>[];
  rentReclaimedLamports: number;
  feeLamports: number;            // = floor(rentReclaimed * 0.20)
  bidsLamports: number;           // = lots.length * BID_LAMPORTS
  userReceivesLamports: number;   // rent - fee + bids
  txs: string[];                  // base64，已由買家部分簽名
};
```

設計決定：

- **用 balance-delta 解析交易。**直接比較每筆交易前後使用者的 SOL、WSOL、穩定幣和代幣餘額變化，不寫任何 DEX 專屬的解析器。`wo/wallet.py` 原型已經證明這個方法對 PumpSwap、Raydium、Meteora 都適用（measured：3 個錢包、192 個 token leg）。
- **`Lot.costUsd` 可以是 `null`。**有些轉入的代幣查不到價格，就老實標示「無價格」，不硬塞 0。
- **`BuryCandidate` 用 union 型別區分可埋和不可埋。**不可埋的一定帶有原因，UI 可以直接顯示成灰色並說明。
- **還能在 Jupiter 賣錢的幣，不設成拒絕條件，只顯示警告。**因為收購價（1,000 lamports）低於每筆交易的基本手續費（5,000 lamports/簽名），沒有人能靠賣垃圾幣給協議賺到收購價，所以這不是安全問題。真正的風險是使用者把還有價值的幣賤賣掉，所以 UI 要提醒「這顆在 Jupiter 還能賣 $X，建議去那邊賣」。

## 2. 架構

```
Next.js (App Router, TS) on Vercel
├─ src/domain/        純函式 + 型別（ledger FIFO、fate 判定、fee 計算、CSV 產生）← 全部有單元測試
├─ src/server/        只在伺服器端執行
│   ├─ coingecko.ts   唯一一個 CoinGecko client：限速、重試、per-token 快取、Pro/免費切換
│   ├─ history.ts     RPC 抓簽名 + 交易 → WalletEvent[]
│   ├─ eligibility.ts 讀 mint 帳戶的 Token-2022 extensions + Jupiter quote
│   └─ buyer.ts       組 Bury 交易，用買家 key 部分簽名
├─ src/app/api/       /api/wallet/[addr]/scan、/api/bury/plan、/api/export
└─ src/app/           頁面：/  /w/[addr]（Wrapped）  /w/[addr]/graveyard  /w/[addr]/export
```

- **RPC 用 Helius 免費方案。**公開 RPC 每筆交易要等約 0.4 秒，一個有 2,000 筆交易的錢包要掃 15 分鐘以上（measured，來自 `wo/wallet.py` 的節流設定），demo 撐不住。
- **CoinGecko 用 Pro API（Analyst 方案，報名者免費）。**開發期間可以先用免費的 GeckoTerminal API，兩者的 onchain 資料形狀相同，只差 base URL 和 header。
- **快取以「代幣」為單位，不以「錢包」為單位。**死幣的歷史不會再變，所以快取同一顆幣可以同時加速所有錢包。MVP 先用伺服器記憶體加上 JSON 檔快取，demo 前先預熱 demo 錢包。真的要對外開放時再換成 Upstash Redis（stretch）。

### 2.1 收購的實作方式（決策 D1，需要你拍板）

| | A. 伺服器共同簽名（推薦用於 MVP） | B. Anchor 鏈上程式 |
|---|---|---|
| 作法 | 伺服器持有買家熱錢包的 key。後端組好整筆交易並以買家身分部分簽名，再交給使用者簽名送出 | 程式用 PDA 當買家，在鏈上檢查 mint extensions 並執行買入、燒毀、關帳 |
| 鏈上可驗證「買家永不轉賣」 | 否，只能靠開源程式碼和熱錢包的交易紀錄 | 是 |
| 需要的工具 | 只有 Node | Rust、Solana CLI、Anchor（這台機器都沒有，安裝約 30–60 分鐘） |
| 主網部署成本 | 0，只要在買家錢包放約 0.05 SOL 支付收購價 | 程式租金約 1.5–2.5 SOL（關閉程式可以拿回）（inferred，依程式大小） |
| 工時 | 約 8 小時 | 約 16 小時以上，含 devnet 測試 |

計畫以 **A** 為主線。`BuryPlan` 的形狀和 B 一致，之後要升級成 B，只需要換掉 `buyer.ts`，UI 和匯出都不用動。B 列為 PR9 stretch，前面都完成、還有時間，而且你願意出部署用的 SOL 時才做。

**A 方案每顆幣的指令序列**（同一筆交易內完成，fee payer 是使用者）：

1. `createAssociatedTokenAccountIdempotent`：建立買家的 ATA，由使用者先墊付押金，第 4 步會退回給使用者。
2. `transferChecked`：把使用者 ATA 裡的全部數量轉到買家 ATA。
3. `burnChecked`：從買家 ATA 燒毀，由買家簽名。
4. `closeAccount`：關閉買家 ATA，押金退回使用者。
5. `closeAccount`：關閉使用者 ATA，押金退回使用者。

每筆交易另外附加三個指令：一個 `SystemProgram.transfer`（買家付給使用者 收購價 × 顆數）、一個 `SystemProgram.transfer`（使用者付給 treasury 手續費），以及一個 `Memo`（記錄 "graveyard sale v1"、顆數、收購價）。

- **交易打包。**builder 會實際序列化，貪婪地把幣塞進同一筆交易，直到快超過 1232 bytes（預估每筆 3–5 顆，用 v0 + ALT 可以更多，屬於 stretch）。
- **一次授權。**用 `signAllTransactions` 讓使用者在錢包只按一次確認。143 顆約需 30–50 筆交易，超過錢包的單次上限時就分批。對外說法要誠實寫「一次授權」，不寫「一筆交易」。
- **送出前模擬。**每筆交易都先 `simulateTransaction`，失敗的幣剔除後重新打包。

## 3. 時程與 PR 依賴圖

```
PR0 scaffold ──┬─> PR1 資料閘門（覆蓋率重測）── 決定 Wrapped 的時間範圍
               ├─> PR2 history + ledger ──┬─> PR4 Wrapped UI ──┐
               ├─> PR3 coingecko + fate ──┤                    ├─> PR8 部署 + demo + 提交
               ├─> PR5 eligibility + buyer ┴─> PR6 Graveyard UI ┤
               └──────────────── PR2 ──────> PR7 匯出 ──────────┘
                                                (PR9 Anchor 程式：stretch，可選)
```

| PR | 內容 | 依賴 | 可平行 | 預估 | 需要你審核互動 |
|---|---|---|---|---|---|
| PR0 | Scaffold、型別、env schema、attribution 元件 | 你提供的 key | — | 2h | |
| PR1 | Pro API 覆蓋率重測（1–6 月） | PR0 | 與 PR2、PR3、PR5 平行 | 2h | |
| PR2 | 交易歷史 + FIFO ledger | PR0 | 是 | 6h | |
| PR3 | CoinGecko client + TokenFate | PR0 | 是 | 5h | |
| PR4 | Wrapped + 死亡證明 UI | PR2、PR3 | | 8h | ✅ |
| PR5 | 資格檢查 + 收購交易 builder | PR0 | 是 | 8h | |
| PR6 | Graveyard 確認畫面與送出流程 | PR3、PR5 | | 5h | ✅ |
| PR7 | 8949 CSV + Koinly 清單 | PR2 | 是 | 3h | |
| PR8 | 部署、README、demo 影片、提交 | 全部 | | 6h | ✅ |
| PR9 | Anchor 程式（stretch） | PR5 | | 16h+ | |

關鍵路徑是 PR0 → PR2/PR3 → PR4 → PR8，約 21 小時。開三條平行工作線的話，總牆鐘時間約 30–36 小時，保留約 30 小時的緩衝來處理意外和 demo 打磨。

### 平行化檢查（throughput checkpoint）

- **必須先做的步驟。**PR0，加上你提供的 CoinGecko 和 Helius key。PR1 的結果只影響 Wrapped 的時間範圍，不擋其他 PR。
- **可以平行的工作線。**PR2（`src/server/history.ts`、`src/domain/ledger.ts`）、PR3（`src/server/coingecko.ts`、`src/domain/fate.ts`）、PR5（`src/server/eligibility.ts`、`src/server/buyer.ts`）三條線修改的檔案互不重疊。
- **共享的可變狀態。**只有 `src/domain/types.ts`。PR0 先把型別定好，之後的 PR 只追加欄位。如果衝突，由我在合併時處理。
- **最小的安全拆分。**PR0 之後開三個 worker，各自使用獨立的 worktree。UI 相關的 PR4 和 PR6 由同一個 worker 依序做，確保視覺風格一致。

## 4. 各 PR 細節

### PR0：Scaffold
- [ ] 依賴：你提供 `COINGECKO_API_KEY`（Analyst）、`HELIUS_API_KEY`，以及買家熱錢包（由我產生新的 keypair，你轉入約 0.05 SOL）
- [ ] 檔案：`package.json`、`next.config.ts`、`src/domain/types.ts`、`src/env.ts`（用 zod 驗證環境變數）、`src/components/Attribution.tsx`、`.env.example`、`.gitignore`、`vitest.config.ts`
- [ ] 改動：`git init`、建立 Next.js 15 + TypeScript strict + Tailwind + wallet-adapter（Phantom、Solflare、Backpack）、vitest、`npm run check`（lint、typecheck、test）
- [ ] 完成後看到：首頁可以連接錢包，頁尾顯示 Data by CoinGecko API
- [ ] 驗證：`npm run check` 全部通過；`git grep -i "api_key\|secret"` 在 repo 中只出現在 `.env.example`；用 `run` skill 開啟首頁並截圖

### PR1：資料閘門（覆蓋率重測）
- [ ] 依賴：PR0
- [ ] 檔案：`scripts/coverage-retest.ts`、`docs/coverage.md`
- [ ] 改動：沿用 `scratchpad/gy` 的抽樣方式（`getBlock` 抽樣 `…pump` mint），改用 Pro API 測 30 顆，分布在 6–11 個月前。檢查三件事：
  1. 交易當下有沒有小時 K 線。
  2. 第一根 K 線和 mint 第一筆簽名時間的差距。
  3. **分鐘 K 線**能往回查多遠。這決定空投代幣成本能不能用分鐘線計價。
- [ ] 完成後看到：`docs/coverage.md` 列出 n、覆蓋率、95% 下界，以及分鐘線可查的範圍
- [ ] 驗證，pass 條件：
  - 1–6 月覆蓋率 ≥ 80%：Wrapped 標示為「2026 全年」。
  - 低於 80%：改標「最近 6 個月」，文案和 UI 一起改。
  - 分鐘線查不到時：空投代幣改用小時線，並標示「估計值」。
- ⚠️ **修正辯論中的說法**：GeckoTerminal 的 trades 端點只回傳最近 24 小時內的 300 筆成交（inferred，依文件，PR1 會一併確認），所以**沒辦法**用來重建歷史成交均價，也沒辦法做死亡證明。死亡時間改用日 K 線判定：最後一根成交量超過 $50 的 K 線。

### PR2：交易歷史 + FIFO ledger
- [ ] 依賴：PR0
- [ ] 檔案：`src/server/history.ts`、`src/domain/ledger.ts`、`src/domain/ledger.test.ts`、`test/fixtures/*.json`
- [ ] 改動：
  - 用 Helius RPC `getSignaturesForAddress` 分頁抓到 2026-01-01，再批次 `getTransaction`，用 balance-delta 轉成 `WalletEvent[]`。
  - `ledger.ts` 是純函式：`events → { lots, disposals, realized, open }`，用 FIFO 配對。
  - 成交價：swap 用交易本身的報價資產數量，再乘上當時的 SOL/USD（`/coins/solana/market_chart/range`，整段只呼叫一次後快取）。
- [ ] 完成後看到：`npm run scan <addr>` 印出摘要，包含 swap、轉入、轉出筆數，以及已實現和未實現的部位
- [ ] 驗證：
  - 單元測試：用從真實錢包錄下的 fixtures，檢查部分賣出、多次買入、空投後賣出、全部賣光這幾種 FIFO 情境。
  - 實測：掃一個公開的活躍交易者錢包，抽 10 筆交易人工比對 Solscan。
  - 效能：測 500 筆交易錢包的掃描時間，pass 條件是 60 秒內（Helius 免費方案，冷快取）。

### PR3：CoinGecko client + TokenFate
- [ ] 依賴：PR0
- [ ] 檔案：`src/server/coingecko.ts`、`src/domain/fate.ts`、`src/domain/fate.test.ts`
- [ ] 改動：
  - client 只開放這幾個方法：`tokenPools(mint)`、`poolOhlcv(pool, tf, before?)`、`tokenInfo(mint)`、`tokenPrices(mints[])`（batch）、`solUsdRange(from,to)`。
  - 內建 token bucket 限速（Analyst 方案 500/min，保守設 300/min）、429 指數退避，以及以 `(endpoint, args)` 為 key 的快取，死幣永久保存。
  - `fate.ts` 是純函式：輸入池子清單、K 線和使用者最後賣出時間，輸出 `TokenFate`。
  - 每顆幣最多取兩個池子：pump.fun 的 bonding curve，加上目前 reserve 最大的池子，再合併 K 線取最高價。
  - 死亡判定：所有池子的 reserve 加總 < $1k，而且 24 小時成交量 < $50（和 PR1 用的定義相同）。
- [ ] 完成後看到：`npm run fate <mint>` 印出 TokenFate
- [ ] 驗證：
  - 單元測試：活著、死亡、死後復活這三種 K 線 fixtures。
  - 實測：用 `scratchpad/gy/coverage.json` 裡 27 顆已知的死幣跑一次，pass 條件是 `status` 有 ≥ 25 顆判定為 `dead`。
  - 效能：200 顆幣冷快取的完成時間，pass 條件是 < 3 分鐘。

### PR4：Wrapped + 死亡證明 UI（需要你審核）
- [ ] 依賴：PR2、PR3
- [ ] 檔案：`src/app/w/[addr]/page.tsx`、`src/app/w/[addr]/components/*`、`src/app/api/wallet/[addr]/scan/route.ts`
- [ ] 改動：
  - 掃描時用串流顯示進度（例如「已分析 84/214 顆」），避免使用者對著空白畫面等。
  - 卡片依序呈現：交易過的幣數、最佳交易、最大賣飛（「你在 $40k 市值賣掉，它後來漲到 $90M」）、死幣數量。
  - 死亡證明格子：每張顯示死亡日期、存活天數、迷你流動性曲線。
  - 分享圖：用 `@vercel/og` 產生 PNG。
- [ ] 完成後看到：貼上一個錢包地址，30–90 秒內看到完整的 Wrapped
- [ ] 驗證：用 `run` skill 開啟 demo 錢包頁面，截圖每張卡片，並確認每個資料區塊都有 Attribution。這個 PR 牽涉互動和視覺，**合併前要等你審核**。

### PR5：資格檢查 + 收購交易 builder
- [ ] 依賴：PR0
- [ ] 檔案：`src/server/eligibility.ts`、`src/server/buyer.ts`、`src/domain/fees.ts`、`src/domain/fees.test.ts`、`src/app/api/bury/plan/route.ts`、`scripts/devnet-hostile-mints.ts`
- [ ] 改動：
  - `eligibility.ts`：用 `getParsedAccountInfo` 讀 mint 帳戶，依 extensions 對照表分類成 `BuryCandidate`。另外向 Jupiter 查詢「全部賣出能拿到多少錢」，結果只用來顯示警告。
  - `buyer.ts`：依第 2.1 節的指令序列打包交易、模擬，最後以買家身分部分簽名。
  - 伺服器只對自己組出來的交易簽名，而且每次簽名前重新檢查一次資格。
  - `fees.ts`：純函式，計算押金、手續費、收購價和使用者淨收入。
- [ ] 完成後看到：`/api/bury/plan` 回傳 `BuryPlan`
- [ ] 驗證：
  - 單元測試：fees 的計算與邊界情況（押金為 0 時不收手續費）。
  - **devnet 實測**：用腳本建立 4 顆 mint，分別是一般 SPL、Token-2022 permanent delegate、Token-2022 transfer hook、Token-2022 transfer fee。pass 條件：前 2 顆埋葬成功（交易後使用者 ATA 已關閉、買家 ATA 不存在、餘額變化符合 BuryPlan）；後 2 顆被拒絕，而且附上正確的原因。
  - **主網小額實測**：用你的 demo 錢包埋 1 顆真實的死幣，在 Solscan 確認。

### PR6：Graveyard 確認畫面與送出流程（需要你審核）
- [ ] 依賴：PR3、PR5
- [ ] 檔案：`src/app/w/[addr]/graveyard/*`
- [ ] 改動：
  - 列出死幣清單，可勾選，不能埋的顯示灰色並說明原因，還能賣錢的加上警告。
  - 確認畫面逐行列出：押金退回 X SOL、Graveyard 手續費（押金的 20%）−Y SOL、收購價 +Z SOL、你實際收到 N SOL。
  - 加上免責聲明「僅供參考，不是稅務建議」。
  - 用 `signAllTransactions` 送出，逐筆顯示進度，完成頁附上 Solscan 連結。
- [ ] 完成後看到：在主網用 demo 錢包完成一次「埋葬 N 顆」
- [ ] 驗證：用 `run` skill 跑完整個流程並截圖。重新整理頁面後狀態要正確，已埋的幣不再出現。合併前要等你審核。

### PR7：匯出
- [ ] 依賴：PR2
- [ ] 檔案：`src/domain/export8949.ts`、`src/domain/export8949.test.ts`、`src/domain/koinlyWorklist.ts`、`src/app/w/[addr]/export/page.tsx`
- [ ] 改動：
  - 8949 格式欄位：描述、取得日期、處分日期、收入、成本、損益、交易 hash。Graveyard 賣出的收入等於收購價換算成 USD。手續費單獨一列。
  - Koinly 修正清單（beta）：每列是「1) 取消標記垃圾幣 2) 設定價值 = $X（CoinGecko，交易 hash）」。
- [ ] 完成後看到：可以下載 CSV
- [ ] 驗證：單元測試確認每列損益加總等於 ledger 的已實現損益，而且每列的交易 hash 都能在 fixtures 找到。這份 CSV 的「已驗證」指的是可以和鏈上紀錄對帳，**不代表 Koinly 會接受**，畫面要誠實標示。

### PR8：部署、README、demo、提交（需要你審核）
- [ ] 依賴：全部
- [ ] 改動：
  - 部署到 Vercel，環境變數只設定在 Vercel 上。
  - README 包含：做什麼、架構圖、用到的 CoinGecko 端點、PR1 覆蓋率數據、稅務免責聲明、已知限制（目前只有美國稅制、名目價賣出的稅務效力未定）。
  - demo 預熱：先把 demo 錢包的快取跑熱。
  - 錄 3 分鐘 demo 影片：Wrapped（0:00）→ 死亡證明（1:00）→ 確認畫面和 Solscan（1:45）→ CSV（2:30）。
  - 在 Superteam Earn 送出，賽道選消費者 App。
- [ ] 驗證：用無痕視窗打開公開網址跑完整流程；`git log -p | grep -i` 檢查不含任何 key；確認影片長度和提交表單的欄位。

### PR9（stretch）：Anchor 程式
只有在 PR0–PR8 都完成、還有 16 小時以上，而且你同意出主網部署的 SOL 時才做。改用程式後，`buyer.ts` 會從「組交易＋部分簽名」變成「呼叫 `bury` 指令」，其餘不變。

## 5. 還沒證實的事

- **1–6 月的資料覆蓋率**：PR1 會測。
- **分鐘 K 線能查多遠**：PR1 會測。
- **收購交易每筆能塞幾顆幣**：PR5 會實測。
- **錢包 `signAllTransactions` 的批次上限**：PR6 會測 Phantom、Solflare 和 Backpack。
- **名目價賣出的稅務效力**：無法靠測試解決，只能在產品內揭露，或找 CPA 提供書面意見。
- **Koinly 實際的匯入行為**：沒有帳號，無法測試，所以標示為 beta。
