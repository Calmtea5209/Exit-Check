// Counts outgoing HTTP calls per service. Install before importing any
// client: each client captures globalThis.fetch when it is created.
const SERVICES: [string, string][] = [
  ["coingecko.com", "coingecko"],
  ["geckoterminal.com", "coingecko"],
  ["jup.ag", "jupiter"],
  ["helius-rpc.com", "rpc"],
  ["solana.com", "rpc"],
];

export function countFetch(): () => Record<string, number> {
  const counts: Record<string, number> = { coingecko: 0, jupiter: 0, rpc: 0 };
  const inner = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const host = new URL(input instanceof Request ? input.url : String(input)).hostname;
    const service = SERVICES.find(([suffix]) => host.endsWith(suffix))?.[1] ?? host;
    counts[service] = (counts[service] ?? 0) + 1;
    return inner(input, init);
  };
  return () => ({ ...counts });
}
