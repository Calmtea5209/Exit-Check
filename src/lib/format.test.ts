import { describe, expect, it } from "vitest";
import {
  count,
  dexName,
  multiple,
  pct,
  price,
  shortMint,
  signedPct,
  usd,
  usdCompact,
  usdShort,
} from "./format";

describe("format", () => {
  it("writes dollars the way the design shows them", () => {
    expect(usd(3665.4)).toBe("$3,665");
    expect(usd(-1334.6)).toBe("−$1,335");
    expect(usdCompact(59_716)).toBe("$59.7k");
    expect(usdCompact(8_412_000)).toBe("$8.4M");
    expect(usdCompact(640)).toBe("$640");
    expect(usdCompact(0.0337)).toBe("$0.03");
    expect(usdCompact(0)).toBe("$0");
    expect(usdShort(500)).toBe("$500");
    expect(usdShort(10_000)).toBe("$10k");
  });

  it("keeps two significant digits on tiny prices", () => {
    expect(price(0.000003)).toBe("$0.0000030");
    expect(price(0.5234)).toBe("$0.52");
    expect(price(1204.5)).toBe("$1,204.50");
  });

  it("signs percents with a real minus", () => {
    expect(pct(0.267)).toBe("26.7%");
    expect(signedPct(0.098)).toBe("+9.8%");
    expect(signedPct(-0.187)).toBe("−18.7%");
    expect(signedPct(-0.13)).toBe("\u221213.0%");
    expect(signedPct(0.0001)).toBe("0.0%");
  });

  it("shows unbounded turnover as infinity", () => {
    expect(multiple(Infinity)).toBe("∞");
    expect(multiple(140.3)).toBe("140×");
    expect(multiple(2.34)).toBe("2.3×");
    expect(multiple(0.003)).toBe("<0.1×");
    expect(multiple(0)).toBe("0×");
    expect(count(4454)).toBe("4,454");
  });

  it("shortens mints and names dexes", () => {
    expect(shortMint("9TgEPgYkzwYHfm4fE7wuuYCqg5pAtKnb1dpq9pLgPCZZ")).toBe("9TgE…PCZZ");
    expect(dexName("pumpswap")).toBe("PumpSwap");
    expect(dexName("some-new_dex")).toBe("Some New Dex");
  });
});
