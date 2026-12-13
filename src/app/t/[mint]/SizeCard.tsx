import Link from "next/link";
import { Suspense } from "react";
import { Card } from "@/components/Card";
import type { ExitCheck, Mint } from "@/domain/types";
import { THRESHOLDS } from "@/domain/verdict";
import { signedPct, usd as dollars, usdShort } from "@/lib/format";
import { Bar } from "@/components/Skeleton";

const SIZE_PRESETS = [500, 1000, 5000, 10000] as const;

export function SizeCard({
  mint,
  usd,
  exit,
}: {
  mint: Mint;
  usd: number;
  exit: Promise<ExitCheck>;
}) {
  return (
    <Card>
      <h2 className="text-[13px] font-semibold text-muted">If you buy</h2>
      <nav aria-label="Buy size" className="mt-3.5 mb-[18px] grid grid-cols-4 gap-2">
        {SIZE_PRESETS.map((p) => (
          <Link
            key={p}
            href={`/t/${mint}?usd=${p}`}
            scroll={false}
            aria-current={p === usd ? "true" : undefined}
            className="radius-control num border-[1.5px] border-line bg-card py-2.5 text-center text-sm leading-[18px] font-bold hover:border-brand-ink aria-[current]:border-brand-ink aria-[current]:bg-brand-soft aria-[current]:text-brand-ink"
          >
            {usdShort(p)}
          </Link>
        ))}
      </nav>
      <Suspense key={usd} fallback={<SizeResultSkeleton usd={usd} />}>
        <SizeResult exit={exit} mint={mint} />
      </Suspense>
    </Card>
  );
}

const LABEL = "You'd get back at today's price";

async function SizeResult({ exit: pending, mint }: { exit: Promise<ExitCheck>; mint: Mint }) {
  const exit = await pending;
  if (exit.kind === "quote_error") {
    return (
      <Result
        hero={<p className="text-[22px] leading-[52px] font-extrabold">Couldn&apos;t get a quote right now</p>}
        delta={
          <a href={`/t/${mint}?usd=${exit.usd}`} className="text-[15px] font-bold text-brand-ink underline underline-offset-2">
            Try again
          </a>
        }
        buy="—"
        sell="—"
      />
    );
  }
  if (exit.kind === "no_route") {
    return (
      <Result
        hero={<p className="text-[28px] leading-[52px] font-extrabold text-danger">No sell route</p>}
        delta={<span className="text-[15px] font-semibold text-muted">Jupiter can&apos;t sell this token for SOL right now.</span>}
        buy="—"
        sell={<span className="text-danger">No route</span>}
      />
    );
  }
  const back = exit.usd * (1 - exit.roundTripIfSettles);
  const costly = exit.roundTripIfSettles >= THRESHOLDS.amberRoundTrip;
  return (
    <Result
      hero={
        <p className="num text-[46px] leading-[52px] font-extrabold">
          {dollars(back)}{" "}
          <small className="text-lg font-semibold tracking-normal text-muted">of {dollars(exit.usd)}</small>
        </p>
      }
      delta={
        <span className={`num text-[15px] font-bold ${costly ? "text-danger" : "text-muted"}`}>
          {dollars(back - exit.usd)} ({signedPct(-exit.roundTripIfSettles)})
        </span>
      }
      buy={signedPct(exit.entryImpact)}
      sell={
        <span className={exit.exitImpact >= THRESHOLDS.amberRoundTrip ? "text-danger" : undefined}>
          {signedPct(-exit.exitImpact)}
        </span>
      }
    />
  );
}

// One layout for the result, its skeleton and its failure states, so the
// card never changes height when the quote lands.
function Result({
  hero,
  delta,
  buy,
  sell,
}: {
  hero: React.ReactNode;
  delta: React.ReactNode;
  buy: React.ReactNode;
  sell: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-[13px] font-semibold text-muted">{LABEL}</p>
      <div className="mt-1">{hero}</div>
      <div className="mt-0.5 flex h-[22px] items-center">{delta}</div>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <Tile label="Buy pushes price" value={buy} />
        <Tile label="Selling all costs" value={sell} />
      </div>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="radius-control bg-bg px-3.5 py-3">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <div className="num mt-1 flex h-7 items-center text-xl font-extrabold">{value}</div>
    </div>
  );
}

function SizeResultSkeleton({ usd }: { usd: number }) {
  return (
    <Result
      hero={
        <p className="flex h-[52px] items-center gap-2.5">
          <Bar className="h-10 w-40" />
          <span className="num text-lg font-semibold text-muted">of {dollars(usd)}</span>
        </p>
      }
      delta={<Bar className="h-4 w-32" />}
      buy={<Bar className="h-5 w-16" />}
      sell={<Bar className="h-5 w-16" />}
    />
  );
}
