"use server";

import { redirect } from "next/navigation";
import { parseMint } from "@/domain/types";

export type CheckMintState = { error: string | null; input: string };

export async function checkMint(
  _prev: CheckMintState,
  form: FormData,
): Promise<CheckMintState> {
  const raw = form.get("mint");
  const input = typeof raw === "string" ? raw : "";
  const mint = parseMint(input);
  if (!mint) {
    return {
      error: input.trim()
        ? "That is not a Solana token address. Paste the mint address (32 to 44 base58 characters)."
        : "Paste a token address first.",
      input,
    };
  }
  redirect(`/t/${mint}`);
}
