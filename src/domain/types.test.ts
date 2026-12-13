import { describe, expect, it } from "vitest";
import { parseMint } from "./types";

const WSOL = "So11111111111111111111111111111111111111112";
const SYSTEM_PROGRAM = "11111111111111111111111111111111"; // 32 chars, 32 zero bytes

describe("parseMint", () => {
  it("accepts a real mint", () => {
    expect(parseMint(WSOL)).toBe(WSOL);
  });

  it("accepts the shortest valid address", () => {
    expect(parseMint(SYSTEM_PROGRAM)).toBe(SYSTEM_PROGRAM);
  });

  it("trims pasted whitespace", () => {
    expect(parseMint(`  ${WSOL}\n`)).toBe(WSOL);
  });

  it.each([
    ["zero", WSOL.replace("S", "0")],
    ["capital O", WSOL.replace("S", "O")],
    ["capital I", WSOL.replace("S", "I")],
    ["lowercase l", WSOL.replace("S", "l")],
    ["non-ASCII", WSOL.replace("S", "Ş")],
    ["0x hex address", "0x" + "a".repeat(40)],
  ])("rejects a non-base58 character (%s)", (_name, input) => {
    expect(parseMint(input)).toBeNull();
  });

  it.each([
    ["empty", ""],
    ["31 chars", "1".repeat(31)],
    ["45 chars", WSOL + "1z"],
  ])("rejects the wrong length (%s)", (_name, input) => {
    expect(parseMint(input)).toBeNull();
  });

  it("rejects base58 that does not decode to 32 bytes", () => {
    expect(parseMint("1".repeat(33))).toBeNull(); // 33 zero bytes
    expect(parseMint("z".repeat(44))).toBeNull(); // more than 32 bytes
  });
});
