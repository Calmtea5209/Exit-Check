import "server-only";
import { z } from "zod";
import { serverEnv } from "@/env";
import type { TokenBalance } from "@/domain/simResult";

const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";
const HELIUS_RPC = "https://mainnet.helius-rpc.com/?api-key=";

// Helius free plan allows 10 requests/s. The public RPC allows 100 per 10 s
// per IP, and 40 per 10 s for one method, so it gets the slower spacing.
const HELIUS_SPACING_MS = 110;
const PUBLIC_SPACING_MS = 260;
const TIMEOUT_MS = 15_000;
const BACKOFF_MS = [1_000, 2_000, 4_000];

export type RpcError =
  | { kind: "network"; method: string; message: string }
  | { kind: "rate_limited"; method: string }
  | { kind: "http"; method: string; status: number }
  // The node answered with a JSON-RPC error object.
  | { kind: "rpc"; method: string; code: number; message: string }
  | { kind: "parse"; method: string; message: string };

export type RpcResult<T> = { ok: true; value: T } | { ok: false; error: RpcError };

const envelope = z.union([
  z.object({ result: z.unknown() }),
  z.object({ error: z.object({ code: z.number(), message: z.string() }) }),
]);

const rawAmount = z
  .string()
  .regex(/^\d+$/)
  .transform((s) => BigInt(s));

const tokenAccounts = z
  .object({
    value: z.array(
      z.object({
        account: z.object({
          owner: z.string(),
          data: z.object({
            parsed: z.object({
              info: z.object({
                mint: z.string(),
                tokenAmount: z.object({ amount: rawAmount, decimals: z.number().int() }),
              }),
            }),
          }),
        }),
      }),
    ),
  })
  .transform((r) =>
    r.value.map(({ account: a }) => ({
      mint: a.data.parsed.info.mint,
      amountRaw: a.data.parsed.info.tokenAmount.amount,
      decimals: a.data.parsed.info.tokenAmount.decimals,
      program: a.owner,
    })),
  );
export type TokenAccount = z.output<typeof tokenAccounts>[number];

const tokenBalances = z.array(
  z.object({
    accountIndex: z.number().int(),
    mint: z.string(),
    owner: z.string().optional(),
    uiTokenAmount: z.object({ amount: rawAmount }),
  }),
);

// Each balance with its account's lamports, read from the same snapshot.
function withLamports(list: z.output<typeof tokenBalances>, lamports: number[]): TokenBalance[] {
  return list.map((b) => ({
    mint: b.mint,
    owner: b.owner ?? null,
    amountRaw: b.uiTokenAmount.amount,
    lamports: BigInt(lamports[b.accountIndex] ?? 0),
  }));
}

// `err` is the runtime's TransactionError: a string such as "AccountNotFound"
// or an object such as {"InstructionError":[3,{"Custom":6001}]}.
const simulation = z
  .object({
    value: z.object({
      err: z.unknown(),
      logs: z.array(z.string()).nullable(),
      unitsConsumed: z.number().nullish(),
      preBalances: z.array(z.number()).nullish(),
      postBalances: z.array(z.number()).nullish(),
      preTokenBalances: tokenBalances.nullish(),
      postTokenBalances: tokenBalances.nullish(),
    }),
  })
  .transform(({ value: v }) => ({
    err: v.err ?? null,
    logs: v.logs ?? [],
    unitsConsumed: v.unitsConsumed ?? 0,
    balances:
      v.preBalances?.length && v.postBalances?.length && v.preTokenBalances && v.postTokenBalances
        ? {
            // Index 0 is the fee payer, which buildSwapFor checks is the owner.
            feePayerLamports: { pre: BigInt(v.preBalances[0]), post: BigInt(v.postBalances[0]) },
            tokens: {
              pre: withLamports(v.preTokenBalances, v.preBalances),
              post: withLamports(v.postTokenBalances, v.postBalances),
            },
          }
        : null,
  }));
export type Simulation = z.output<typeof simulation>;

// jsonParsed decodes token-program accounts, so a mint reads as type "mint".
// Other programs' data comes back as [base64, encoding] and has no type.
const parsedData = z.object({ parsed: z.object({ type: z.string() }) });
const accountInfo = z
  .object({ value: z.object({ owner: z.string(), data: z.unknown() }).nullable() })
  .transform(({ value }) =>
    value ? { owner: value.owner, parsedType: parsedData.safeParse(value.data).data?.parsed.type ?? null } : null,
  );
export type AccountInfo = z.output<typeof accountInfo>;

export type RpcDeps = {
  url: string;
  fetch?: typeof fetch;
  minSpacingMs?: number;
  backoffMs?: readonly number[];
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The Helius URL carries the key, so no message may echo it.
const redact = (s: string) => s.replace(/api-key=[^&\s"']+/g, "api-key=***");

export function createRpcClient({
  url,
  fetch: doFetch = globalThis.fetch,
  minSpacingMs = PUBLIC_SPACING_MS,
  backoffMs = BACKOFF_MS,
}: RpcDeps) {
  let nextSlotAt = 0;
  let calls = 0;

  async function takeSlot(): Promise<void> {
    const now = Date.now();
    const at = Math.max(now, nextSlotAt);
    nextSlotAt = at + minSpacingMs;
    if (at > now) await sleep(at - now);
  }

  async function call<S extends z.ZodType>(
    method: string,
    params: unknown[],
    schema: S,
  ): Promise<RpcResult<z.output<S>>> {
    for (let attempt = 0; ; attempt++) {
      await takeSlot();
      calls += 1;
      let res: Response;
      try {
        res = await doFetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (e) {
        return { ok: false, error: { kind: "network", method, message: redact(String(e)) } };
      }
      if (res.status === 429) {
        await res.body?.cancel();
        if (attempt >= backoffMs.length) return { ok: false, error: { kind: "rate_limited", method } };
        await sleep(backoffMs[attempt]);
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel();
        return { ok: false, error: { kind: "http", method, status: res.status } };
      }
      const body = envelope.safeParse(await res.json().catch(() => null));
      if (!body.success) {
        return { ok: false, error: { kind: "parse", method, message: "not a JSON-RPC response" } };
      }
      if ("error" in body.data) {
        const { code, message } = body.data.error;
        return { ok: false, error: { kind: "rpc", method, code, message: redact(message) } };
      }
      const parsed = schema.safeParse(body.data.result);
      if (!parsed.success) {
        return { ok: false, error: { kind: "parse", method, message: parsed.error.message } };
      }
      return { ok: true, value: parsed.data };
    }
  }

  return {
    // With a mint filter the node finds the mint's program itself, so one
    // call covers SPL and Token-2022. A program filter lists one program.
    tokenAccountsByOwner: (owner: string, filter: { mint: string } | { programId: string }) =>
      call("getTokenAccountsByOwner", [owner, filter, { encoding: "jsonParsed" }], tokenAccounts),

    // Null when the account does not exist, as for a wallet that never held SOL.
    accountInfo: (address: string) =>
      call("getAccountInfo", [address, { encoding: "jsonParsed" }], accountInfo),

    // Never signs and never broadcasts: the node swaps in a fresh blockhash.
    simulateTransaction: (txBase64: string) =>
      call(
        "simulateTransaction",
        [txBase64, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true }],
        simulation,
      ),

    calls: () => calls,
  };
}

export type RpcClient = ReturnType<typeof createRpcClient>;

// One client per server process, so every request shares the limiter.
let client: RpcClient | undefined;
export function rpc(): RpcClient {
  const key = serverEnv().HELIUS_API_KEY;
  client ??= key
    ? createRpcClient({ url: HELIUS_RPC + key, minSpacingMs: HELIUS_SPACING_MS })
    : createRpcClient({ url: PUBLIC_RPC });
  return client;
}
