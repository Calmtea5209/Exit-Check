import Link from "next/link";
import { Card } from "@/components/Card";
import { Bar } from "@/components/Skeleton";
import { TokenAvatar } from "@/components/TokenAvatar";
import { type Holding, isPricedButUnsellable, type Liquidity, proceedsOf } from "@/domain/holdings";
import type { SellSim } from "@/domain/types";
import { THRESHOLDS } from "@/domain/verdict";
import { shortMint, signedPct, sol, tokens, usdAmount } from "@/lib/format";
import { SIM_GAP_TEXT } from "@/lib/simCopy";
import type { HoldingsScan } from "@/server/holdings";

const COLUMNS = "desk:grid-cols-[1.4fr_0.8fr_0.9fr_1.1fr_1.5fr_auto]";

const LIQUIDITY_TEXT: Record<Liquidity, { label: string; hint: string }> = {
  negligible: { label: "Deep enough", hint: "under 0.5% of the pools" },
  thin: { label: "Thin pools", hint: "big against the pools" },
  unpriced: { label: "No price", hint: "CoinGecko can't price it" },
};

type SimGap = Extract<SellSim, { kind: "unavailable" }>["reason"];
const SIM_GAP_SHORT: Record<SimGap, string> = {
  no_route: "no sell route",
  quote_error: "no quote",
  rpc_error: "node didn't answer",
  owner_unfunded: "too little SOL for the fee",
};

export function PositionList({ scan }: { scan: HoldingsScan }) {
  const priced = scan.positions.filter((p) => p.liquidity !== "unpriced");
  const unpriced = scan.positions.filter((p) => p.liquidity === "unpriced");
  const { nfts, overCap } = scan.omitted;
  return (
    <Card className="px-4 desk:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-2 desk:px-0">
        <h2 className="text-sm font-extrabold">Positions</h2>
        <p className="text-xs text-muted">Largest CoinGecko value first</p>
      </div>
      <Header />
      <ul className="mt-2 flex flex-col gap-1.5">
        {priced.map((p) => (
          <Row key={p.mint} h={p} solUsd={scan.solUsd} />
        ))}
      </ul>
      {unpriced.length > 0 && (
        <details className="mt-3 px-2 desk:px-0">
          <summary className="cursor-pointer py-2 text-sm font-semibold text-muted hover:text-ink">
            {unpriced.length === 1 ? "1 token CoinGecko can't price" : `${unpriced.length} tokens CoinGecko can't price`}
          </summary>
          <ul className="mt-1 flex flex-col gap-1.5">
            {unpriced.map((p) => (
              <Row key={p.mint} h={p} solUsd={scan.solUsd} />
            ))}
          </ul>
        </details>
      )}
      {(nfts > 0 || overCap > 0) && (
        <p className="mt-3 px-2 text-xs text-muted desk:px-0">
          Not shown:{" "}
          {[nfts > 0 && `${nfts} NFT${nfts === 1 ? "" : "s"}`, overCap > 0 && `${overCap} more tokens past the first 120`]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </Card>
  );
}

function Header() {
  return (
    <div className={`mt-4 hidden gap-4 px-3 text-xs font-semibold text-muted desk:grid ${COLUMNS}`} aria-hidden>
      <span>Token</span>
      <span>Amount</span>
      <span>CoinGecko value</span>
      <span>Liquidity</span>
      <span>You&apos;d actually get</span>
      <span className="w-[118px]" />
    </div>
  );
}

function Row({ h, solUsd }: { h: Holding; solUsd: number | null }) {
  const flagged = isPricedButUnsellable(h, solUsd);
  const symbol = h.symbol ?? shortMint(h.mint);
  return (
    <li
      className={`radius-control grid grid-cols-2 items-center gap-x-4 gap-y-3 px-3 py-3 ${COLUMNS} ${
        flagged ? "bg-danger-soft" : "odd:bg-bg"
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <TokenAvatar image={h.imageUrl} symbol={symbol} size={32} />
        <div className="min-w-0">
          <Link href={`/t/${h.mint}`} className="block truncate text-[15px] font-extrabold hover:text-brand-ink">
            {symbol}
          </Link>
          <p className="num truncate text-xs text-muted" title={h.mint}>
            {shortMint(h.mint)}
          </p>
        </div>
      </div>
      <Cell label="Amount">
        <span className="num font-semibold">{tokens(Number(h.amountRaw) / 10 ** h.decimals)}</span>
      </Cell>
      <Cell label="CoinGecko value">
        <span className={`num font-bold ${flagged ? "text-danger line-through decoration-2" : ""}`}>
          {h.valueUsd === null ? "—" : usdAmount(h.valueUsd)}
        </span>
      </Cell>
      <Cell label="Liquidity">
        <Liquidity h={h} />
      </Cell>
      <Cell label="You'd actually get">
        <SimCell h={h} solUsd={solUsd} flagged={flagged} />
      </Cell>
      <a
        href={`https://jup.ag/swap/${h.mint}-SOL`}
        target="_blank"
        rel="noopener noreferrer"
        className="radius-control col-start-2 row-start-1 justify-self-end border-[1.5px] border-line bg-card px-3 py-2 text-center text-xs font-bold whitespace-nowrap hover:border-brand-ink hover:text-brand-ink desk:col-start-auto desk:row-start-auto desk:w-[118px]"
      >
        Sell on Jupiter
      </a>
    </li>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 text-sm">
      <p className="text-xs font-semibold text-muted desk:sr-only">{label}</p>
      {children}
    </div>
  );
}

function Liquidity({ h }: { h: Holding }) {
  const { label, hint } = LIQUIDITY_TEXT[h.liquidity];
  const exit = h.exit;
  let detail: React.ReactNode = hint;
  if (h.liquidity === "thin" && exit) {
    if (exit.kind === "ok") {
      detail = (
        <span className={exit.exitImpact >= THRESHOLDS.amberRoundTrip ? "font-bold text-danger" : undefined}>
          selling all {signedPct(-exit.exitImpact)}
        </span>
      );
    } else if (exit.kind === "no_route") {
      detail = <span className="font-bold text-danger">no sell route</span>;
    } else {
      detail = "quote didn't load";
    }
  }
  return (
    <>
      <p className="font-semibold">{label}</p>
      <p className="num text-xs text-muted">{detail}</p>
    </>
  );
}

function SimCell({ h, solUsd, flagged }: { h: Holding; solUsd: number | null; flagged: boolean }) {
  const sim = h.sim;
  if (!sim) return <p className="text-xs text-muted">not simulated</p>;
  if (sim.kind === "unavailable") {
    return (
      <p className="text-xs text-muted" title={SIM_GAP_TEXT[sim.reason]}>
        not simulated: {SIM_GAP_SHORT[sim.reason]}
      </p>
    );
  }
  if (sim.kind === "reverted") {
    return (
      <>
        <p className="font-bold text-danger">Sell fails</p>
        <p className="text-xs font-semibold text-danger">reverted on mainnet</p>
      </>
    );
  }
  const p = proceedsOf(sim, solUsd);
  return (
    <>
      <p className={`num font-bold ${flagged ? "text-danger" : ""}`}>
        {p?.usd != null ? usdAmount(p.usd) : sol(sim.solOut)}
        {p?.usd != null && <span className="ml-1.5 text-xs font-semibold text-muted">{sol(sim.solOut)}</span>}
      </p>
      {flagged && <p className="text-xs font-bold text-danger">Priced, but not sellable at that price</p>}
    </>
  );
}

export function PositionListSkeleton() {
  return (
    <Card className="px-4 desk:px-6">
      <div className="px-2 desk:px-0">
        <Bar className="h-4 w-24" />
      </div>
      <Header />
      <ul className="mt-2 flex flex-col gap-1.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className={`radius-control grid grid-cols-2 items-center gap-4 px-3 py-3 ${COLUMNS}`}>
            <div className="flex items-center gap-3">
              <Bar className="size-8" />
              <Bar className="h-4 w-20" />
            </div>
            <Bar className="h-4 w-16" />
            <Bar className="h-4 w-16" />
            <Bar className="h-4 w-20" />
            <Bar className="h-4 w-24" />
            <Bar className="col-start-2 row-start-1 h-8 w-[118px] justify-self-end desk:col-start-auto desk:row-start-auto" />
          </li>
        ))}
      </ul>
    </Card>
  );
}
