import { io } from "next/cache";
import { Suspense } from "react";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Nav } from "@/components/Nav";
import type { TokenSim } from "@/domain/simResult";
import { type ExitCheck, type Mint, parseMint } from "@/domain/types";
import { shortMint } from "@/lib/format";
import { computeExit } from "@/server/exitCheck";
import { simulateForToken } from "@/server/simulate";
import { getSnapshot } from "@/server/snapshot";
import { MarketCard } from "./MarketCard";
import { SizeCard } from "./SizeCard";
import { Bar } from "@/components/Skeleton";
import { VerdictCard } from "./VerdictCard";

const DEFAULT_USD = 5000;
const MIN_USD = 1;
const MAX_USD = 1_000_000;

export default function TokenPage({ params, searchParams }: PageProps<"/t/[mint]">) {
  return (
    <>
      <Nav />
      <Suspense fallback={<TokenSkeleton />}>
        <Token params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function parseUsd(raw: string | string[] | undefined): number {
  const n = Number(typeof raw === "string" ? raw : NaN);
  return Number.isFinite(n) && n >= MIN_USD && n <= MAX_USD ? n : DEFAULT_USD;
}

async function Token({
  params,
  searchParams,
}: Pick<PageProps<"/t/[mint]">, "params" | "searchParams">) {
  const [{ mint: raw }, query] = await Promise.all([params, searchParams]);
  const mint = parseMint(raw);
  if (!mint) return <InvalidMint />;
  const usd = parseUsd(query.usd);

  // The API clients read the clock for their caches, so this render is request-time.
  await io();
  const snap = await getSnapshot(mint);
  if (!snap.ok) {
    return snap.error.kind === "not_found" ? (
      <UnknownToken mint={mint} />
    ) : (
      <EmptyState
        title="Couldn't reach CoinGecko right now"
        body="The token data didn't load. Nothing is wrong with the token as far as we know. Try again in a moment."
        actions={[
          { href: `/t/${mint}?usd=${usd}`, label: "Try again", reload: true },
          { href: "/", label: "Back home" },
        ]}
      />
    );
  }
  const s = snap.value;
  if (s.pools.length === 0) return <UnknownToken mint={mint} symbol={s.symbol} />;

  // Started here, awaited by each card's own Suspense: the snapshot paints first.
  const exit: Promise<ExitCheck> = computeExit(mint, usd, s).catch((e: unknown) => ({
    kind: "quote_error",
    usd,
    message: String(e),
  }));
  // About 2 s: a real recent buyer selling about `usd` worth on mainnet.
  const sim: Promise<TokenSim> = simulateForToken(mint, usd).catch(() => ({
    kind: "unavailable",
    reason: "rpc_error",
    message: "the simulation threw",
  }));

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 desk:grid-cols-[1.25fr_1fr]">
        <VerdictCard snapshot={s} exit={exit} usd={usd} />
        <SizeCard mint={mint} usd={usd} exit={exit} />
      </div>
      <MarketCard snapshot={s} mint={mint} usd={usd} sim={sim} />
    </div>
  );
}

function InvalidMint() {
  return (
    <EmptyState
      tone="danger"
      title="That's not a Solana token address"
      body={
        <>
          A token address is 32 to 44 letters and numbers, like{" "}
          <span className="num font-semibold break-all text-ink">
            9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ
          </span>
          . To find a token by name, use the search bar.
        </>
      }
      actions={[{ href: "/", label: "Back home" }]}
    />
  );
}

function UnknownToken({ mint, symbol }: { mint: Mint; symbol?: string }) {
  return (
    <EmptyState
      title={symbol ? `${symbol} has no trading pools yet` : "We can't find this token"}
      body={
        <>
          CoinGecko has no Solana pool for{" "}
          <span className="num font-semibold text-ink" title={mint}>
            {shortMint(mint)}
          </span>
          , so there is no exit to check. Make sure you copied the token&apos;s
          mint address, not a wallet or a pool.
        </>
      }
      actions={[
        { href: "/", label: "Search another token" },
        { href: `/w/${mint}`, label: "Check it as a wallet" },
      ]}
    />
  );
}

function TokenSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy>
      <span className="sr-only">Loading the token…</span>
      <div className="grid gap-5 desk:grid-cols-[1.25fr_1fr]">
        <Card className="min-h-[327px]">
          <div className="flex items-center gap-3.5">
            <Bar className="size-[52px]" />
            <div className="flex flex-col gap-2">
              <Bar className="h-6 w-28" />
              <Bar className="h-3.5 w-48" />
            </div>
          </div>
        </Card>
        <Card className="min-h-[327px]">
          <Bar className="h-3.5 w-20" />
        </Card>
      </div>
      <Card className="min-h-[305px]">
        <Bar className="h-4 w-28" />
      </Card>
    </div>
  );
}
