import { Suspense } from "react";
import type { TokenSim } from "@/domain/simResult";
import { count, shortMint, sol, usdAmount } from "@/lib/format";
import { SIM_GAP_TEXT, solscanAccount } from "@/lib/simCopy";
import { Bar } from "@/components/Skeleton";

// The mainnet sell simulation for the selected size. Keyed on the size so a
// new size shows the skeleton again instead of the last size's answer.
export function SimulationRow({ sim, usd: size }: { sim: Promise<TokenSim>; usd: number }) {
  return (
    <Suspense key={size} fallback={<SimSkeleton />}>
      <SimResult sim={sim} />
    </Suspense>
  );
}

async function SimResult({ sim: pending }: { sim: Promise<TokenSim> }) {
  const res = await pending;
  if (res.kind === "unavailable") {
    return (
      <Row tone="neutral" icon="◎" meta="A gap in the check, not a warning about the token.">
        <b className="font-bold text-ink">Mainnet simulation unavailable.</b> {SIM_GAP_TEXT[res.reason]}
      </Row>
    );
  }
  const { sim, owner, usdApprox, solUsd } = res;
  const holder = (
    <a
      href={solscanAccount(owner)}
      target="_blank"
      rel="noopener noreferrer"
      title={owner}
      className="num font-semibold text-brand-ink underline underline-offset-2"
    >
      {shortMint(owner)}
    </a>
  );
  if (sim.kind === "unavailable") {
    return (
      <Row tone="neutral" icon="◎" meta={<>Holder {holder}</>}>
        <b className="font-bold text-ink">Mainnet simulation unavailable.</b> {SIM_GAP_TEXT[sim.reason]}
      </Row>
    );
  }
  if (sim.kind === "reverted") {
    return (
      <Row
        tone="danger"
        icon="!"
        meta={
          <details className="group">
            <summary className="cursor-pointer list-none">
              Holder {holder} · <span className="font-semibold text-ink underline underline-offset-2">Show the last log lines</span>
            </summary>
            <pre className="radius-control mt-2 overflow-x-auto bg-bg p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-ink">
              {[sim.error, ...sim.logsTail].join("\n")}
            </pre>
          </details>
        }
      >
        <b className="font-bold text-danger">The sell transaction fails on mainnet.</b> This token may not be sellable.
        A real holder tried to sell {usdAmount(usdApprox)} worth and the transaction reverted. Simulated, nothing sent.
      </Row>
    );
  }
  return (
    <Row
      tone="clear"
      icon="◎"
      meta={
        <>
          Holder {holder} · <span className="num">{count(sim.computeUnits)}</span> compute units
        </>
      }
    >
      <b className="font-bold text-ink">Mainnet simulation:</b> a real holder selling{" "}
      <b className="num font-bold text-ink">{usdAmount(usdApprox)}</b> worth right now would receive{" "}
      <b className="num font-bold text-ink">{sol(sim.solOut)}</b>{" "}
      <span className="num">
        (≈{usdAmount(sim.solOut * solUsd)}, quote {sol(sim.quotedSolOut)})
      </span>
      . Simulated on Solana mainnet, nothing sent.
    </Row>
  );
}

const TILE: Record<"clear" | "danger" | "neutral", string> = {
  clear: "bg-clear-soft text-clear",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-bg text-muted",
};

// One layout for every state and the skeleton, so the card keeps its height
// when the simulation lands.
function Row({
  tone,
  icon,
  meta,
  children,
}: {
  tone: keyof typeof TILE;
  icon: React.ReactNode;
  meta: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[86px] items-start gap-[18px]" aria-live="polite">
      <span
        aria-hidden
        className={`radius-control grid size-[46px] shrink-0 place-items-center font-extrabold ${TILE[tone]}`}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] leading-normal text-muted">{children}</p>
        <div className="mt-1.5 text-xs text-muted">{meta}</div>
      </div>
    </div>
  );
}

function SimSkeleton() {
  return (
    <Row tone="neutral" icon="◎" meta={<Bar className="h-3 w-48" />}>
      <span className="sr-only">Simulating a real holder&apos;s sell on mainnet…</span>
      <span className="flex flex-col gap-2 pt-1">
        <Bar className="h-3.5 w-full" />
        <Bar className="h-3.5 w-3/4" />
      </span>
    </Row>
  );
}
