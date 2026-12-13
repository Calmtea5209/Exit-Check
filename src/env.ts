import "server-only";
import { z } from "zod";

// A blank line copied from .env.example means "not set".
const optionalKey = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z.string().optional(),
);

const schema = z.object({
  COINGECKO_API_KEY: z.string().min(1),
  HELIUS_API_KEY: optionalKey,
});

export type ServerEnv = z.infer<typeof schema>;

// Read on call, not at import, so `next build` works without a .env file.
export function serverEnv(): ServerEnv {
  const result = schema.safeParse(process.env);
  if (!result.success) {
    // Name the keys only. Never echo values.
    const keys = result.error.issues.map((i) => i.path.join("."));
    throw new Error(`Invalid server env: ${keys.join(", ")}`);
  }
  return result.data;
}
