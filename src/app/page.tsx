import { MintForm } from "@/components/MintForm";

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-8 px-6 py-16">
      <header className="flex flex-col gap-3">
        <h1 className="text-4xl font-semibold tracking-tight">Exit Check</h1>
        <p className="text-lg text-zinc-400">
          Know your real exit before you buy.
        </p>
      </header>
      <MintForm />
    </div>
  );
}
