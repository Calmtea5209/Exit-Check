import { Suspense } from "react";
import { Card } from "@/components/Card";
import { TokenAvatar } from "@/components/TokenAvatar";
import type { ExitCheck, TokenSnapshot } from "@/domain/types";
import { dexName, pct, price, shortMint } from "@/lib/format";
import { explain, look, TONE_CLASS } from "./explain";
import { Gauge } from "./Gauge";
import { Bar } from "@/components/Skeleton";

// A loss of this fraction fills the whole arc.
const GAUGE_FULL = 0.5;

export function VerdictCard({
  snapshot: s,
  exit,
  usd,
}: {
  snapshot: TokenSnapshot;
  exit: Promise<ExitCheck>;
  usd: number;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-3">
        <TokenAvatar image={s.image} symbol={s.symbol} size={52} />
        <div className="min-w-[200px] flex-1">
          <h1 className="truncate text-[26px] leading-tight font-extrabold" title={s.name}>
            {s.symbol}
          </h1>
          <p className="num mt-0.5 truncate text-[13px] text-muted">
            <span title={s.mint}>{shortMint(s.mint)}</span>
            {s.pools[0] && ` · ${dexName(s.pools[0].dex)}`}
            {s.priceUsd !== null && ` · ${price(s.priceUsd)}`}
          </p>
        </div>
        <Suspense key={usd} fallback={<Bar className="h-[30px] w-[132px]" />}>
          <VerdictPill exit={exit} />
        </Suspense>
      </div>
      <Suspense key={usd} fallback={<VerdictBodySkeleton />}>
        <VerdictBody exit={exit} snapshot={s} />
      </Suspense>
    </Card>
  );
}

async function VerdictPill({ exit }: { exit: Promise<ExitCheck> }) {
  const { tone, label } = look(await exit);
  return (
    <span
      className={`radius-pill inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-bold whitespace-nowrap ${TONE_CLASS[tone].pill}`}
    >
      <span aria-hidden className={`radius-pill size-1.5 ${TONE_CLASS[tone].dot}`} />
      {label}
    </span>
  );
}

async function VerdictBody({
  exit: pending,
  snapshot,
}: {
  exit: Promise<ExitCheck>;
  snapshot: TokenSnapshot;
}) {
  const exit = await pending;
  const { tone } = look(exit);
  const { headline, sentence } = explain(exit, snapshot);
  const gauge =
    exit.kind === "ok"
      ? { fill: Math.max(0, exit.roundTripIfSettles) / GAUGE_FULL, value: pct(Math.max(0, exit.roundTripIfSettles)), label: "lost if price settles back" }
      : exit.kind === "no_route"
        ? { fill: 1, value: "—", label: "no sell route found" }
        : { fill: null, value: "—", label: "no quote yet" };
  return (
    <VerdictLayout gauge={<Gauge tone={tone} {...gauge} />}>
      <h2 className="text-[22px] leading-tight font-extrabold">{headline}</h2>
      <p className="num mt-1.5 text-sm leading-[1.55] text-muted">
        {sentence}
        {exit.kind === "quote_error" && (
          <>
            {" "}
            <a href={`/t/${snapshot.mint}?usd=${exit.usd}`} className="font-bold text-brand-ink underline underline-offset-2">
              Try again
            </a>
          </>
        )}
      </p>
    </VerdictLayout>
  );
}

function VerdictLayout({ gauge, children }: { gauge: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mt-[22px] grid items-center gap-6 desk:grid-cols-[200px_1fr]">
      {gauge}
      <div>{children}</div>
    </div>
  );
}

function VerdictBodySkeleton() {
  return (
    <VerdictLayout gauge={<Gauge tone="neutral" fill={null} value={<Bar className="mx-auto my-2 h-7 w-24" />} label="checking the exit…" />}>
      <Bar className="h-[22px] w-4/5" />
      <div className="mt-3 flex flex-col gap-2.5">
        <Bar className="h-3.5 w-full" />
        <Bar className="h-3.5 w-full" />
        <Bar className="h-3.5 w-11/12" />
        <Bar className="h-3.5 w-2/3" />
      </div>
    </VerdictLayout>
  );
}
