import { afterEach, describe, expect, it, vi } from "vitest";
import { serverEnv } from "./env";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("serverEnv", () => {
  it("throws, naming the key, when COINGECKO_API_KEY is missing", () => {
    vi.stubEnv("COINGECKO_API_KEY", undefined);
    expect(() => serverEnv()).toThrow(/COINGECKO_API_KEY/);
  });

  it("throws when COINGECKO_API_KEY is blank", () => {
    vi.stubEnv("COINGECKO_API_KEY", "");
    expect(() => serverEnv()).toThrow(/COINGECKO_API_KEY/);
  });

  it("does not echo env values in the error", () => {
    vi.stubEnv("COINGECKO_API_KEY", "");
    vi.stubEnv("HELIUS_API_KEY", "helius-test-value");
    expect(() => serverEnv()).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining("helius-test-value"),
      }),
    );
  });

  it("returns the keys, treating a blank HELIUS_API_KEY as unset", () => {
    vi.stubEnv("COINGECKO_API_KEY", "cg-test-value");
    vi.stubEnv("HELIUS_API_KEY", "");
    expect(serverEnv()).toEqual({
      COINGECKO_API_KEY: "cg-test-value",
      HELIUS_API_KEY: undefined,
    });
  });

  it("reads env at call time, not at import", () => {
    vi.stubEnv("COINGECKO_API_KEY", "first");
    expect(serverEnv().COINGECKO_API_KEY).toBe("first");
    vi.stubEnv("COINGECKO_API_KEY", "second");
    expect(serverEnv().COINGECKO_API_KEY).toBe("second");
  });
});
