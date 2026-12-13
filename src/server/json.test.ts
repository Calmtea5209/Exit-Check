import { describe, expect, it } from "vitest";
import { toJsonText } from "./json";

describe("toJsonText", () => {
  it("writes bigint as a decimal string and non-finite numbers by name", () => {
    expect(JSON.parse(toJsonText({ raw: BigInt("340282366920938463463374607431768211455"), t: Infinity, n: -Infinity, x: NaN, f: 1.5 }))).toEqual({
      raw: "340282366920938463463374607431768211455",
      t: "Infinity",
      n: "-Infinity",
      x: "NaN",
      f: 1.5,
    });
  });
});
