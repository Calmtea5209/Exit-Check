import { Card } from "@/components/Card";
import type { TokenSim } from "@/domain/simResult";
import type { Authority, Mint, TokenSnapshot } from "@/domain/types";
import { THRESHOLDS } from "@/domain/verdict";
import { count, dexName, multiple, oneDecimal, usdCompact } from "@/lib/format";
import { SimulationRow } from "./SimulationRow";

const HONEYPOT_TEXT: Record<TokenSnapshot["honeypot"], string> = {
  yes: "flagged",
  no: "not flagged",
  unknown: "not rated",
};

export function MarketCard({
  snapshot: s,
  mint,
  usd,
  sim,
}: {
  snapshot: TokenSnapshot;
  mint: Mint;
  usd: number;
  sim: Promise<TokenSim>;
}) {
  const buyers = sum(s.pools.map((p) => p.buyers24));
  const sellers = sum(s.pools.map((p) => p.sellers24));
  const dexes = new Set(s.pools.map((p) => p.dex));
  const top = s.pools[0];
  const poolCount = `${s.pools.length} ${s.pools.length === 1 ? "pool" : "pools"}`;

  return (
    <Card>
      <h2 className="text-sm font-extrabold">Market check</h2>
      <dl className="mt-5 grid grid-cols-2 gap-5 desk:grid-cols-4">
        <Stat
          label="24h volume ÷ depth"
          value={multiple(s.turnover)}
          hot={s.turnover > THRESHOLDS.turnover}
          hint={
            Number.isFinite(s.turnover)
              ? `over ${THRESHOLDS.turnover}× means bots, not buyers`
              : "volume with no pool depth"
          }
        />
        <Stat
          label="Pool depth"
          value={usdCompact(s.totalReserveUsd)}
          hint={
            dexes.size === 1
              ? `${poolCount} on ${dexName(top.dex)}`
              : `${poolCount}, deepest on ${dexName(top.dex)}`
          }
        />
        <Stat
          label="Buyers / sellers 24h"
          value={`${count(buyers)}\u2009/\u2009${count(sellers)}`}
          hot={buyers > 0 && sellers / buyers < THRESHOLDS.sellerBuyerRatio}
          hint={buyers + sellers > 0 ? "unique wallets" : "no trades in 24h"}
        />
        <Stat
          label="Top 10 holders"
          value={s.top10Pct === null ? "—" : `${oneDecimal(s.top10Pct)}%`}
          hint={
            <>
              honeypot:{" "}
              <span className={s.honeypot === "yes" ? "font-bold text-danger" : undefined}>
                {HONEYPOT_TEXT[s.honeypot]}
              </span>
            </>
          }
        />
      </dl>
      <p className="mt-4 text-xs text-muted">
        Mint authority <AuthorityText value={s.mintAuthority} /> · Freeze authority{" "}
        <AuthorityText value={s.freezeAuthority} />
        {s.top10Pct !== null && s.top10Pct > THRESHOLDS.top10Pct && (
          <> · The top 10 wallets hold over half the supply, so a few sellers can move the price.</>
        )}
      </p>
      <div className="mt-5 flex flex-col gap-4 desk:flex-row desk:items-center">
        <div className="min-w-0 flex-1">
          <SimulationRow sim={sim} usd={usd} />
        </div>
        <a
          href={`https://jup.ag/swap/SOL-${mint}`}
          target="_blank"
          rel="noopener noreferrer"
          className="radius-control bg-ink px-[18px] py-3 text-center text-sm font-bold whitespace-nowrap text-card hover:bg-brand hover:text-card"
        >
          Open in Jupiter
        </a>
      </div>
    </Card>
  );
}

function Stat({
  label,
  value,
  hint,
  hot = false,
}: {
  label: string;
  value: string;
  hint: React.ReactNode;
  hot?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] font-semibold text-muted">{label}</dt>
      <dd className={`num mt-1.5 text-[22px] leading-tight font-extrabold whitespace-nowrap desk:text-[28px] ${hot ? "text-danger" : ""}`}>
        {value}
      </dd>
      <dd className="mt-1 text-xs text-muted">{hint}</dd>
    </div>
  );
}

function AuthorityText({ value }: { value: Authority }) {
  if (value === "active") return <span className="font-bold text-danger">active</span>;
  if (value === "revoked") return <span className="font-semibold text-ink">revoked</span>;
  return <span>not rated</span>;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
