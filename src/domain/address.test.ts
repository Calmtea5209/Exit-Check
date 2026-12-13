import { describe, expect, it } from "vitest";
import { pageFor, TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "./address";
import type { Mint } from "./types";

const ADDR = "9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ" as Mint;
const SYSTEM = "11111111111111111111111111111111";

describe("pageFor", () => {
  it.each([
    ["an SPL mint", { owner: TOKEN_PROGRAM, parsedType: "mint" }],
    ["a Token-2022 mint", { owner: TOKEN_2022_PROGRAM, parsedType: "mint" }],
  ])("sends %s to the token page", (_name, account) => {
    expect(pageFor(ADDR, account)).toBe(`/t/${ADDR}`);
  });

  it.each([
    ["a wallet holding SOL", { owner: SYSTEM, parsedType: null }],
    ["an address with no account yet", null],
    ["a token account", { owner: TOKEN_PROGRAM, parsedType: "account" }],
    ["a program's data account", { owner: "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", parsedType: null }],
  ])("sends %s to the wallet page", (_name, account) => {
    expect(pageFor(ADDR, account)).toBe(`/w/${ADDR}`);
  });
});
