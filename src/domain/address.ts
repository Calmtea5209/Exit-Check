import type { Mint } from "./types";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

// What getAccountInfo said about an address: null when no account exists.
export type AccountKind = { owner: string; parsedType: string | null } | null;

// A token mint goes to its token page; anything else is a wallet. Token
// accounts and Token-2022 mints share a size, so the token program's own
// decoding ("mint") decides, not the data length.
export function pageFor(address: Mint, account: AccountKind): `/t/${string}` | `/w/${string}` {
  const isMint =
    account !== null &&
    (account.owner === TOKEN_PROGRAM || account.owner === TOKEN_2022_PROGRAM) &&
    account.parsedType === "mint";
  return isMint ? `/t/${address}` : `/w/${address}`;
}
