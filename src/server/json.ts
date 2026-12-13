// JSON for API responses. Raw token amounts are bigint and become decimal
// strings. Non-finite numbers (an Infinity turnover) become the strings
// "Infinity", "-Infinity" and "NaN" instead of JSON.stringify's silent null.
export function toJsonText(value: unknown, indent?: number): string {
  return JSON.stringify(
    value,
    (_key, v: unknown) => {
      if (typeof v === "bigint") return v.toString();
      if (typeof v === "number" && !Number.isFinite(v)) return String(v);
      return v;
    },
    indent,
  );
}

export function jsonResponse(value: unknown, status = 200): Response {
  return new Response(toJsonText(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
