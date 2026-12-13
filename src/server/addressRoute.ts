import "server-only";
import { pageFor } from "@/domain/address";
import type { Mint } from "@/domain/types";
import { rpc } from "./rpc";

// Token page or wallet page for a pasted address, from one getAccountInfo.
// If the node can't answer, the token page still works from CoinGecko alone
// and offers the wallet page from its "can't find this token" state.
export async function pageForAddress(address: Mint): Promise<string> {
  const info = await rpc().accountInfo(address);
  return info.ok ? pageFor(address, info.value) : `/t/${address}`;
}
