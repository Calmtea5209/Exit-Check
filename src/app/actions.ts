"use server";

import { redirect } from "next/navigation";
import { parseMint } from "@/domain/types";

// A mint goes straight to its token page. Anything else is a name or symbol
// to disambiguate, because symbols collide.
export async function search(form: FormData): Promise<void> {
  const raw = form.get("q");
  const q = typeof raw === "string" ? raw.trim() : "";
  if (!q) redirect("/");
  const mint = parseMint(q);
  redirect(mint ? `/t/${mint}` : `/search?q=${encodeURIComponent(q)}`);
}
