/** All money is integer micro-USD (1 USD = 1_000_000 micros). */
export const MICROS_PER_USD = 1_000_000;

export function usdToMicros(usd: number): number {
  if (!Number.isFinite(usd)) throw new Error("Invalid USD amount");
  return Math.round(usd * MICROS_PER_USD);
}

export function formatMicros(micros: number | bigint | string | null | undefined, opts: { precise?: boolean } = {}): string {
  const n = Number(micros ?? 0);
  const usd = n / MICROS_PER_USD;
  const digits = opts.precise || (Math.abs(usd) < 1 && usd !== 0) ? 3 : 2;
  return usd.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: digits });
}
