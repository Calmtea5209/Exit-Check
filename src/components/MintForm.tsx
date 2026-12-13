"use client";

import { useActionState } from "react";
import { checkMint, type CheckMintState } from "@/app/actions";

const initialState: CheckMintState = { error: null, input: "" };

export function MintForm() {
  const [state, formAction, pending] = useActionState(checkMint, initialState);

  return (
    <form action={formAction} className="flex w-full flex-col gap-2" noValidate>
      <label htmlFor="mint" className="text-sm text-zinc-400">
        Paste a Solana token address
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="mint"
          name="mint"
          type="text"
          defaultValue={state.input}
          key={state.input}
          placeholder="So11111111111111111111111111111111111111112"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "mint-error" : undefined}
          className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-3 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none aria-[invalid]:border-red-500"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-emerald-500 px-5 py-3 text-sm font-medium text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-60"
        >
          {pending ? "Checking…" : "Check exit"}
        </button>
      </div>
      <p id="mint-error" role="alert" className="min-h-5 text-sm text-red-400">
        {state.error}
      </p>
    </form>
  );
}
