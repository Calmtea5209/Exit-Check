import Link from "next/link";
import { Suspense } from "react";
import { parseMint } from "@/domain/types";

export default function TokenPage({ params }: PageProps<"/t/[mint]">) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-16">
      <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-300">
        ← Check another token
      </Link>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        {params.then(({ mint }) => (
          <TokenHeader raw={mint} />
        ))}
      </Suspense>
    </div>
  );
}

function TokenHeader({ raw }: { raw: string }) {
  const mint = parseMint(raw);
  if (!mint) {
    return (
      <p role="alert" className="text-red-400">
        That is not a Solana token address.
      </p>
    );
  }
  return (
    <header className="flex flex-col gap-2">
      <p className="text-sm text-zinc-500">Token</p>
      <h1 className="break-all font-mono text-lg text-zinc-100">{mint}</h1>
      <p className="text-zinc-400">The exit check for this token is coming soon.</p>
    </header>
  );
}
