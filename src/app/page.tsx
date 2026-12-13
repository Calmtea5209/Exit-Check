import Link from "next/link";
import { Card } from "@/components/Card";
import { Nav } from "@/components/Nav";
import { SearchBar } from "@/components/SearchBar";

const EXAMPLES = [
  { symbol: "TENEO", mint: "9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ" },
  { symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { symbol: "BERN", mint: "CKfatsPMUf8SkiURsDXs7eK6GWb4Jsd6UDbs7twMCWxo" },
] as const;
const EXAMPLE_WALLET = "5JTAL2eenHvPTCjS2FXkWTTCj1PZw3rViZrqeiFD3XDi";

export default function Home() {
  return (
    <>
      <Nav search={false} />
      <div className="flex flex-1 flex-col items-center justify-center py-12 text-center desk:py-20">
        <h1 className="max-w-[640px] text-[34px] leading-[1.1] font-extrabold tracking-[-0.02em] desk:text-[46px]">
          Know your real exit before you buy.
        </h1>
        <p className="mt-4 max-w-[520px] text-[15px] leading-relaxed text-muted">
          Check a Solana token before you buy it, or paste a wallet to see what
          its bags really sell for. Exit Check simulates the sale on mainnet, so
          you see what you would really get back.
        </p>
        <div className="mt-8 w-full max-w-[600px]">
          <SearchBar size="hero" autoFocus />
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[13px]">
          <span className="font-semibold text-muted">Try</span>
          {EXAMPLES.map((e) => (
            <Link
              key={e.mint}
              href={`/t/${e.mint}?usd=5000`}
              className="radius-pill bg-card px-4 py-2 font-bold shadow-bar hover:text-brand-ink"
            >
              {e.symbol}
            </Link>
          ))}
          <Link
            href={`/w/${EXAMPLE_WALLET}`}
            className="radius-pill bg-brand-soft px-4 py-2 font-bold text-brand-ink shadow-bar hover:bg-brand hover:text-card"
          >
            Check a wallet
          </Link>
        </div>
        <CaseStudy />
      </div>
    </>
  );
}

// A dated snapshot, read off the live wallet page on the day. Static, so the
// home page spends no API calls.
function CaseStudy() {
  return (
    <Card className="mt-12 w-full max-w-[760px] text-left desk:mt-16">
      <p className="text-[13px] font-semibold text-muted">Case study · snapshot from 13 Dec 2026, 14:25 UTC</p>
      <h2 className="mt-1 text-[22px] leading-snug font-extrabold">
        We scanned a real trader&apos;s wallet.
      </h2>
      <dl className="mt-5 grid gap-x-2.5 desk:grid-cols-3">
        <CaseTile label="CoinGecko valued it at" value="$408,468" hint="across 35 positions" />
        <CaseTile
          label="Selling its 5 largest positions on Solana mainnet (simulated) returns"
          value="$2,405"
          hint="CoinGecko says $404,351"
        />
        <CaseTile
          label="4 of those 5, which CoinGecko values at $401,694 in total, sell for"
          value="about 3¢"
          hint="for all four together, simulated"
          danger
        />
      </dl>
      <div className="mt-5 flex flex-col gap-4 desk:flex-row desk:items-center desk:justify-between">
        <p className="text-[13px] leading-relaxed text-muted">
          The largest is TENEO. Its pools held $59.7k at 06:36 UTC and 6¢ by 14:25 UTC, yet CoinGecko still
          prices this wallet&apos;s TENEO at $392,213. Balances and prices have moved since. The live page scans
          it again.
        </p>
        <Link
          href={`/w/${EXAMPLE_WALLET}`}
          className="radius-control shrink-0 bg-brand px-5 py-3 text-center text-[15px] font-bold text-card hover:bg-ink hover:text-card"
        >
          See this wallet live
        </Link>
      </div>
    </Card>
  );
}

function CaseTile({ label, value, hint, danger = false }: { label: string; value: string; hint: string; danger?: boolean }) {
  return (
    // Subgrid rows line the three values up however the labels wrap.
    <div className="radius-control row-span-3 mb-2.5 grid grid-rows-subgrid gap-0 bg-bg px-3.5 py-3 desk:mb-0">
      <dt className="text-xs leading-snug font-semibold text-muted">{label}</dt>
      <dd className={`num mt-2 self-end text-[28px] leading-tight font-extrabold ${danger ? "text-danger" : ""}`}>{value}</dd>
      <dd className="text-xs leading-snug text-muted">{hint}</dd>
    </div>
  );
}
