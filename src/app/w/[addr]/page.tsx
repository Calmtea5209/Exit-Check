import { io } from "next/cache";
import { Suspense } from "react";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Nav } from "@/components/Nav";
import { Bar } from "@/components/Skeleton";
import { summarize, type WalletSummary } from "@/domain/holdings";
import { parseMint } from "@/domain/types";
import { count, shortMint, sol, usd, usdAmount } from "@/lib/format";
import { solscanAccount } from "@/lib/simCopy";
import { getHoldings, type HoldingsScan, SIMULATED_POSITIONS } from "@/server/holdings";
import { PositionList, PositionListSkeleton } from "./PositionList";

export default function WalletPage({ params }: PageProps<"/w/[addr]">) {
  return (
    <>
      <Nav />
      <Suspense fallback={<WalletSkeleton />}>
        <Wallet params={params} />
      </Suspense>
    </>
  );
}

async function Wallet({ params }: Pick<PageProps<"/w/[addr]">, "params">) {
  const owner = parseMint((await params).addr);
  if (!owner) return <InvalidAddress />;
  return (
    <Suspense fallback={<WalletSkeleton owner={owner} />}>
      <Scan owner={owner} />
    </Suspense>
  );
}

async function Scan({ owner }: { owner: string }) {
  // The API clients read the clock for their caches, so this render is request-time.
  await io();
  const res = await getHoldings(owner);
  if (!res.ok) {
    return (
      <EmptyState
        title="Couldn't read this wallet right now"
        body="The Solana node or CoinGecko didn't answer, so the positions didn't load. Nothing is wrong with the wallet as far as we know. Try again in a moment."
        actions={[
          { href: `/w/${owner}`, label: "Try again", reload: true },
          { href: "/", label: "Back home" },
        ]}
      />
    );
  }
  const scan = res.value;
  if (scan.positions.length === 0) return <EmptyWallet scan={scan} />;
  const summary = summarize(scan.positions, scan.solUsd);
  return (
    <div className="flex flex-col gap-5">
      <SummaryCard owner={owner} summary={summary} solUsd={scan.solUsd} overCap={scan.omitted.overCap} />
      {summary.unsellable > 0 && <UnsellableCallout summary={summary} />}
      <PositionList scan={scan} />
    </div>
  );
}

function OwnerLine({ owner }: { owner: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[13px] font-semibold text-muted">Wallet</p>
      <h1 className="num mt-0.5 text-[26px] leading-tight font-extrabold" title={owner}>
        {shortMint(owner)}
      </h1>
      <p className="num mt-0.5 text-[13px] break-all text-muted">
        {owner} ·{" "}
        <a
          href={solscanAccount(owner)}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-brand-ink underline underline-offset-2"
        >
          Solscan
        </a>
      </p>
    </div>
  );
}

function SummaryCard({
  owner,
  summary: s,
  solUsd,
  overCap,
}: {
  owner: string;
  summary: WalletSummary;
  solUsd: number | null;
  overCap: number; // positions past the pricing cap, not in `s`
}) {
  return (
    <Card>
      <OwnerLine owner={owner} />
      <div className="mt-6 grid gap-5 desk:grid-cols-[1.25fr_1fr] desk:items-end">
        <div>
          <p className="text-[13px] font-semibold text-muted">
            {s.simulated > 0
              ? `What you'd actually get for your ${s.simulated === 1 ? "largest position" : `${s.simulated} largest positions`}`
              : "What you'd actually get"}
          </p>
          {s.simulated > 0 ? (
            <>
              <p className="num mt-1 text-[46px] leading-[52px] font-extrabold">
                {s.proceeds.usd !== null ? usdAmount(s.proceeds.usd) : sol(s.proceeds.sol)}{" "}
                <small className="text-lg font-semibold tracking-normal text-muted">
                  of {usd(s.simulatedValueUsd)}
                </small>
              </p>
              <p className="num mt-1 text-sm text-muted">
                {sol(s.proceeds.sol)} from selling {s.simulated === 1 ? "it" : "them"} on Solana mainnet, simulated,
                nothing sent. CoinGecko values {s.simulated === 1 ? "it" : "them"} at {usd(s.simulatedValueUsd)}.
              </p>
            </>
          ) : (
            <p className="mt-2 text-[15px] leading-relaxed text-muted">
              No sell could be simulated. CoinGecko prices none of the larger positions, or the
              simulations didn&apos;t run. Each position below says which.
            </p>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-2.5">
          {overCap > 0 ? (
            <>
              <Tile label="Positions checked" value={`${count(s.positions)} of ${count(s.positions + overCap)}`} />
              <Tile label={`CoinGecko value, those ${count(s.positions)}`} value={usd(s.valueUsd)} />
            </>
          ) : (
            <>
              <Tile label="Positions" value={count(s.positions)} />
              <Tile label="CoinGecko value, all" value={usd(s.valueUsd)} />
            </>
          )}
          <p className="col-span-2 text-xs text-muted">
            {overCap > 0 && `Only the first ${count(s.positions)} tokens the node lists are checked, so larger positions may be missing. `}
            {solUsd !== null && `SOL priced at ${usd(solUsd)} by Jupiter.`}
          </p>
        </dl>
      </div>
    </Card>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="radius-control bg-bg px-3.5 py-3">
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className="num mt-1 text-xl font-extrabold">{value}</dd>
    </div>
  );
}

function UnsellableCallout({ summary: s }: { summary: WalletSummary }) {
  const n = s.unsellable;
  return (
    <section className="radius-card flex items-start gap-[18px] bg-danger-soft p-6" aria-label="Priced, but not sellable">
      <span aria-hidden className="radius-control grid size-[46px] shrink-0 place-items-center bg-card text-lg font-extrabold text-danger">
        !
      </span>
      <div>
        <h2 className="text-[17px] leading-snug font-extrabold text-danger">
          {n === 1 ? "1 position is priced, but not sellable at that price" : `${n} positions are priced, but not sellable at that price`}
        </h2>
        <p className="num mt-1 text-sm leading-relaxed text-ink">
          CoinGecko values {n === 1 ? "it" : "them"} at {usd(s.unsellableValueUsd)}, yet selling on mainnet returns
          under 10% of that, or fails outright. The price is real somewhere, just not for the tokens in this wallet.
        </p>
      </div>
    </section>
  );
}

function EmptyWallet({ scan }: { scan: HoldingsScan }) {
  const nfts = scan.omitted.nfts;
  return (
    <EmptyState
      title="This wallet holds no tokens"
      body={
        <>
          We found no SPL or Token-2022 balance for{" "}
          <span className="num font-semibold text-ink" title={scan.owner}>
            {shortMint(scan.owner)}
          </span>
          {nfts > 0 ? `, only ${nfts === 1 ? "1 NFT" : `${nfts} NFTs`}, which have no pool to sell into` : ""}. If you
          meant a token&apos;s address, check it as a token instead.
        </>
      }
      actions={[
        { href: "/", label: "Back home" },
        { href: `/t/${scan.owner}`, label: "Check it as a token" },
      ]}
    />
  );
}

function InvalidAddress() {
  return (
    <EmptyState
      tone="danger"
      title="That's not a Solana address"
      body={
        <>
          A wallet address is 32 to 44 letters and numbers, like{" "}
          <span className="num font-semibold break-all text-ink">5JTAL2eenHvPTCjS2FXkWTTCj1PZw3rViZrqeiFD3XDi</span>.
        </>
      }
      actions={[{ href: "/", label: "Back home" }]}
    />
  );
}

function WalletSkeleton({ owner }: { owner?: string }) {
  return (
    <div className="flex flex-col gap-5" aria-busy>
      <Card>
        {owner ? (
          <OwnerLine owner={owner} />
        ) : (
          <div className="flex flex-col gap-2">
            <Bar className="h-3.5 w-16" />
            <Bar className="h-7 w-40" />
            <Bar className="h-3.5 w-72 max-w-full" />
          </div>
        )}
        <div className="mt-6 grid gap-5 desk:grid-cols-[1.25fr_1fr] desk:items-end">
          <div>
            <p className="text-[13px] font-semibold text-muted" role="status">
              Simulating your {SIMULATED_POSITIONS} largest positions on mainnet…
            </p>
            <div className="mt-1 flex h-[52px] items-center">
              <Bar className="h-10 w-48" />
            </div>
            <p className="mt-1 text-sm text-muted">Reading balances, pricing them on CoinGecko, then selling each one on a copy of mainnet. This takes a few seconds.</p>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="radius-control h-[68px] bg-bg" />
            <div className="radius-control h-[68px] bg-bg" />
          </div>
        </div>
      </Card>
      <PositionListSkeleton />
    </div>
  );
}
