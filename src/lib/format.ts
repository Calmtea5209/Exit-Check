// Display formats. Every caller renders the result inside a `num` element.

const MINUS = "−";

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const oneDecimalFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const fixedDecimal = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

// 54, 50.4
export function oneDecimal(n: number): string {
  return oneDecimalFormat.format(n);
}

// $3,665
export function usd(n: number): string {
  return `${n < 0 ? MINUS : ""}$${whole.format(Math.abs(n))}`;
}

const DUST_USD = 1e-6;

// $59.8k, $8.4M, $1.2B, $640, $0.03, and <$0.000001 below that, where
// toPrecision would switch to exponent notation.
export function usdCompact(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? MINUS : "";
  if (a >= 1e9) return `${sign}$${oneDecimalFormat.format(a / 1e9)}B`;
  if (a >= 1e6) return `${sign}$${oneDecimalFormat.format(a / 1e6)}M`;
  if (a >= 1e3) return `${sign}$${oneDecimalFormat.format(a / 1e3)}k`;
  if (a >= 1 || a === 0) return `${sign}$${whole.format(a)}`;
  if (a < DUST_USD) return `${sign}<$0.000001`;
  return `${sign}$${a.toPrecision(1)}`;
}

// $3,665 from a dollar up, $0.007 below: proceeds that can be a fraction of a cent.
export function usdAmount(n: number): string {
  return Math.abs(n) >= 1 ? usd(n) : usdCompact(n);
}

const twoDecimals = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const twoSignificant = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 2 });

// 81.94 SOL, 0.98 SOL, 0.00005 SOL
export function sol(n: number): string {
  return `${n >= 1 || n === 0 ? twoDecimals.format(n) : twoSignificant.format(n)} SOL`;
}

// A token balance: 336.97M, 4,790.97, 0.0012
export function tokens(n: number): string {
  if (n >= 1e9) return `${oneDecimalFormat.format(n / 1e9)}B`;
  if (n >= 1e6) return `${oneDecimalFormat.format(n / 1e6)}M`;
  if (n >= 1 || n === 0) return twoDecimals.format(n).replace(/\.00$/, "");
  return twoSignificant.format(n);
}

// $1k, $5k, $500: the size presets.
export function usdShort(n: number): string {
  return n >= 1e3 ? `$${oneDecimalFormat.format(n / 1e3)}k` : `$${whole.format(n)}`;
}

// $0.0000030, $0.52, $1,204.50
export function price(n: number): string {
  if (n >= 1) {
    return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `$${n.toLocaleString("en-US", {
    minimumSignificantDigits: 2,
    maximumSignificantDigits: 2,
    maximumFractionDigits: 20,
  })}`;
}

// A fraction as a percent: 0.267 → 26.7%
export function pct(fraction: number): string {
  return `${fixedDecimal.format(fraction * 100)}%`;
}

// A fraction as a signed percent: +9.8%, −18.7%
export function signedPct(fraction: number): string {
  const s = fixedDecimal.format(Math.abs(fraction * 100));
  if (s === "0.0") return "0.0%";
  return `${fraction < 0 ? MINUS : "+"}${s}%`;
}

// Turnover: ∞, 140×, 2.3×, <0.1×
export function multiple(n: number): string {
  if (!Number.isFinite(n)) return "∞";
  if (n > 0 && n < 0.05) return "<0.1×";
  return `${n >= 10 ? whole.format(n) : oneDecimalFormat.format(n)}×`;
}

// 4,454
export function count(n: number): string {
  return whole.format(n);
}

// 9TgE…PCZZ
export function shortMint(mint: string): string {
  return `${mint.slice(0, 4)}…${mint.slice(-4)}`;
}

const DEX_NAMES: Record<string, string> = {
  pumpswap: "PumpSwap",
  "pump-fun": "Pump.fun",
  raydium: "Raydium",
  "raydium-clmm": "Raydium CLMM",
  "raydium-cp": "Raydium CP",
  "raydium-launchlab": "Raydium LaunchLab",
  orca: "Orca",
  meteora: "Meteora",
  "meteora-dlmm": "Meteora DLMM",
  "meteora-damm-v2": "Meteora DAMM",
  "meteora-dbc": "Meteora DBC",
  phoenix: "Phoenix",
  lifinity: "Lifinity",
};

// CoinGecko dex ids → names people recognise. Unknown ids get title case.
export function dexName(id: string): string {
  return (
    DEX_NAMES[id] ??
    id
      .split(/[-_]/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ")
  );
}
