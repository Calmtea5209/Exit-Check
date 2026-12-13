import Link from "next/link";
import { Nav } from "@/components/Nav";
import { SearchBar } from "@/components/SearchBar";

const EXAMPLES = [
  { symbol: "TENEO", mint: "9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ" },
  { symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { symbol: "BERN", mint: "CKfatsPMUf8SkiURsDXs7eK6GWb4Jsd6UDbs7twMCWxo" },
] as const;

export default function Home() {
  return (
    <>
      <Nav search={false} />
      <div className="flex flex-1 flex-col items-center justify-center py-12 text-center desk:py-20">
        <h1 className="max-w-[640px] text-[34px] leading-[1.1] font-extrabold tracking-[-0.02em] desk:text-[46px]">
          Know your real exit before you buy.
        </h1>
        <p className="mt-4 max-w-[520px] text-[15px] leading-relaxed text-muted">
          Paste a Solana token. Exit Check quotes the buy and the sell at your
          size, so you see what you would really get back.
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
              className="radius-pill bg-card px-4 py-2 font-bold shadow-bar hover:text-brand"
            >
              {e.symbol}
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
