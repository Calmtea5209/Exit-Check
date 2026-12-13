import { z } from "zod";
import { parseMint } from "./types";

// Wire shapes of the CoinGecko onchain API (GeckoTerminal serves the same
// bodies). Each schema parses a whole response into a flat record, so no
// caller ever sees the JSON:API envelope or a numeric string.

// CoinGecko sends most numbers as decimal strings.
const numeric = z
  .union([z.number(), z.string().trim().min(1).transform(Number)])
  .pipe(z.number());
const numericOrNull = numeric.nullish().transform((v) => v ?? null);
const textOrNull = z
  .string()
  .nullish()
  .transform((v) => v ?? null);

const mint = z.string().transform((s, ctx) => {
  const m = parseMint(s);
  if (m === null) {
    ctx.addIssue({ code: "custom", message: "not a Solana mint" });
    return z.NEVER;
  }
  return m;
});

// Relationship ids look like "solana_<address>".
const relatedId = z
  .object({ data: z.object({ id: z.string() }) })
  .transform((r) => r.data.id.replace(/^solana_/, ""));

const tokenInfoAttributes = z.object({
  address: mint,
  name: z.string(),
  symbol: z.string(),
  decimals: z.number().int(),
  image_url: textOrNull,
  gt_score: numericOrNull,
  holders: z
    .object({
      distribution_percentage: z.object({ top_10: numericOrNull }).nullish(),
    })
    .nullish(),
  developer_holding_percentage: numericOrNull,
  mint_authority: textOrNull,
  freeze_authority: textOrNull,
  is_honeypot: textOrNull,
});

export const tokenInfoResponse = z
  .object({ data: z.object({ attributes: tokenInfoAttributes }) })
  .transform(({ data: { attributes: a } }) => ({
    mint: a.address,
    name: a.name,
    symbol: a.symbol,
    decimals: a.decimals,
    imageUrl: a.image_url,
    gtScore: a.gt_score,
    top10Pct: a.holders?.distribution_percentage?.top_10 ?? null,
    devHoldingPct: a.developer_holding_percentage,
    // Raw flag values. The snapshot decides what they mean.
    mintAuthority: a.mint_authority,
    freezeAuthority: a.freeze_authority,
    isHoneypot: a.is_honeypot,
  }));
export type CgTokenInfo = z.output<typeof tokenInfoResponse>;

const pool = z
  .object({
    attributes: z.object({
      address: z.string(),
      name: z.string(),
      reserve_in_usd: numericOrNull,
      volume_usd: z.object({ h24: numeric }),
      transactions: z.object({
        h24: z.object({
          buys: numeric,
          sells: numeric,
          buyers: numeric,
          sellers: numeric,
        }),
      }),
      // Price of the token the request was made for. Only the token-pools
      // endpoint sends it.
      token_price_usd: numericOrNull,
    }),
    relationships: z.object({
      base_token: relatedId,
      quote_token: relatedId,
      dex: relatedId,
    }),
  })
  .transform(({ attributes: a, relationships: r }) => ({
    address: a.address,
    name: a.name,
    dex: r.dex,
    baseMint: r.base_token,
    quoteMint: r.quote_token,
    reserveUsd: a.reserve_in_usd ?? 0,
    vol24Usd: a.volume_usd.h24,
    buys24: a.transactions.h24.buys,
    sells24: a.transactions.h24.sells,
    buyers24: a.transactions.h24.buyers,
    sellers24: a.transactions.h24.sellers,
    tokenPriceUsd: a.token_price_usd,
  }));
export type CgPool = z.output<typeof pool>;

export const poolsResponse = z
  .object({ data: z.array(pool) })
  .transform((r) => r.data);

export const tokensMultiResponse = z
  .object({
    data: z.array(
      z.object({
        attributes: z.object({
          address: mint,
          name: z.string(),
          symbol: z.string(),
          decimals: z.number().int(),
          image_url: textOrNull,
          price_usd: numericOrNull,
          total_reserve_in_usd: numericOrNull,
        }),
      }),
    ),
  })
  .transform((r) =>
    r.data.map(({ attributes: a }) => ({
      mint: a.address,
      name: a.name,
      symbol: a.symbol,
      decimals: a.decimals,
      imageUrl: a.image_url,
      priceUsd: a.price_usd,
      totalReserveUsd: a.total_reserve_in_usd,
    })),
  );
export type CgTokenPrice = z.output<typeof tokensMultiResponse>[number];

export const tradesResponse = z
  .object({
    data: z.array(
      z.object({
        attributes: z.object({
          tx_hash: z.string(),
          tx_from_address: z.string(),
          block_timestamp: z.string(),
          kind: z.enum(["buy", "sell"]),
          from_token_address: z.string(),
          to_token_address: z.string(),
          from_token_amount: numeric,
          to_token_amount: numeric,
          volume_in_usd: numeric,
        }),
      }),
    ),
  })
  .transform((r) =>
    r.data.map(({ attributes: a }) => ({
      txHash: a.tx_hash,
      trader: a.tx_from_address,
      at: Date.parse(a.block_timestamp),
      kind: a.kind,
      fromToken: a.from_token_address,
      toToken: a.to_token_address,
      fromAmount: a.from_token_amount,
      toAmount: a.to_token_amount,
      volumeUsd: a.volume_in_usd,
    })),
  );
export type CgTrade = z.output<typeof tradesResponse>[number];
