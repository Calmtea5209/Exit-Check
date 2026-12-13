import Link from "next/link";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Nav } from "@/components/Nav";
import { TokenAvatar } from "@/components/TokenAvatar";
import { parseMint } from "@/domain/types";
import { dexName, usdCompact } from "@/lib/format";
import { hitsFromPools, sameNameCount, type SearchHit } from "@/lib/searchResults";
import { pageForAddress } from "@/server/addressRoute";
import { coingecko } from "@/server/coingecko";

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  const query = searchParams.then(({ q }) => (typeof q === "string" ? q.trim() : ""));
  return (
    <>
      <Nav />
      <Suspense fallback={<ResultsSkeleton />}>
        <Results query={query} />
      </Suspense>
    </>
  );
}

async function Results({ query }: { query: Promise<string> }) {
  const q = await query;
  if (!q) redirect("/");
  // The API clients read the clock for their caches and limiters, so this render is request-time.
  await io();
  const address = parseMint(q);
  if (address) redirect(await pageForAddress(address));

  const cg = coingecko();
  const found = await cg.searchPools(q);
  if (!found.ok) {
    return (
      <EmptyState
        title="Search is unavailable right now"
        body="CoinGecko didn't answer. Try again in a moment, or paste the token's address to skip search."
        actions={[
          { href: `/search?q=${encodeURIComponent(q)}`, label: "Try again", reload: true },
          { href: "/", label: "Back home" },
        ]}
      />
    );
  }
  const bare = hitsFromPools(found.value);
  if (bare.length === 0) {
    return (
      <EmptyState
        title={`No Solana pools match “${q}”`}
        body="Check the spelling, or paste the token's address instead. Exit Check only knows tokens that trade in a pool on Solana."
        actions={[{ href: "/", label: "Back home" }]}
      />
    );
  }
  const meta = await cg.tokensMulti(bare.map((h) => h.mint));
  const hits = meta.ok ? hitsFromPools(found.value, meta.value) : bare;
  const sameName = sameNameCount(hits, q);

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[22px] font-extrabold">Results for “{q}”</h1>
        <span className="num text-[13px] font-semibold text-muted">
          {hits.length} {hits.length === 1 ? "token" : "tokens"}, deepest pool first
        </span>
      </div>
      {sameName > 1 && (
        <p
          role="note"
          className="radius-control mt-4 flex items-center gap-2.5 bg-caution-soft px-4 py-3 text-sm font-semibold"
        >
          <span aria-hidden className="radius-pill size-2 shrink-0 bg-caution" />
          <span>
            <span className="num">{sameName}</span> different tokens use this
            name — check the address.
          </span>
        </p>
      )}
      <ul className="mt-4 divide-y divide-line">
        {hits.map((hit) => (
          <ResultRow key={hit.mint} hit={hit} />
        ))}
      </ul>
    </Card>
  );
}

function ResultRow({ hit }: { hit: SearchHit }) {
  return (
    <li>
      <Link
        href={`/t/${hit.mint}?usd=5000`}
        className="radius-control -mx-3 grid grid-cols-[40px_1fr] items-center gap-x-3.5 gap-y-1 px-3 py-3.5 hover:bg-bg desk:grid-cols-[40px_minmax(0,1fr)_auto]"
      >
        <span className="row-span-2 desk:row-span-1">
          <TokenAvatar image={hit.image} symbol={hit.symbol} size={40} />
        </span>
        <span className="min-w-0">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-[15px] font-extrabold">{hit.symbol}</span>
            {hit.name && (
              <span className="truncate text-[13px] font-medium text-muted">{hit.name}</span>
            )}
          </span>
          <span className="num mt-0.5 block text-[13px] font-semibold break-all text-ink">
            {hit.mint}
          </span>
        </span>
        <span className="flex items-baseline gap-3 text-[13px] text-muted desk:flex-col desk:items-end desk:gap-0.5">
          <span className="num text-[15px] font-extrabold text-ink">
            {usdCompact(hit.reserveUsd)}
          </span>
          <span>
            {hit.pools > 1 ? `${hit.pools} pools · ` : ""}
            {dexName(hit.dex)}
          </span>
        </span>
      </Link>
    </li>
  );
}

function ResultsSkeleton() {
  return (
    <Card>
      <div className="h-7 w-56 animate-pulse radius-pill bg-line" />
      <ul className="mt-4 divide-y divide-line" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="flex items-center gap-3.5 py-3.5">
            <span className="radius-pill size-10 animate-pulse bg-line" />
            <span className="flex flex-1 flex-col gap-2">
              <span className="h-4 w-24 animate-pulse radius-pill bg-line" />
              <span className="h-3.5 w-72 max-w-full animate-pulse radius-pill bg-line" />
            </span>
          </li>
        ))}
      </ul>
      <span className="sr-only">Searching…</span>
    </Card>
  );
}
