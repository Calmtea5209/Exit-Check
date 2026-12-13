"use server";

import { redirect } from "next/navigation";
import { parseMint } from "@/domain/types";
import { pageForAddress } from "@/server/addressRoute";

// An address goes to its token or wallet page. Anything else is a name or
// symbol to disambiguate, because symbols collide.
export async function search(form: FormData): Promise<void> {
  const raw = form.get("q");
  const q = typeof raw === "string" ? raw.trim() : "";
  if (!q) redirect("/");
  const address = parseMint(q);
  redirect(address ? await pageForAddress(address) : `/search?q=${encodeURIComponent(q)}`);
}
