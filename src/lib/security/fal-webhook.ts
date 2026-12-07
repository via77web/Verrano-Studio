import { createHash, createPublicKey, verify } from "node:crypto";

/**
 * fal.ai webhook verification (docs verified 2026-12-07):
 * message = request_id \n user_id \n timestamp \n sha256_hex(raw body); ED25519; keys from JWKS; ±300 s.
 */
export const FAL_JWKS_URL = "https://rest.fal.ai/.well-known/jwks.json";
const TOLERANCE_S = 300;
const CACHE_MS = 12 * 60 * 60 * 1000;

interface Jwk { kty?: string; crv?: string; x?: string }
let cache: { keys: Jwk[]; at: number } | null = null;

export async function fetchFalJwks(fetchImpl: typeof fetch = fetch): Promise<Jwk[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.keys;
  const res = await fetchImpl(FAL_JWKS_URL, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Could not fetch fal JWKS: ${res.status}`);
  const json = (await res.json()) as { keys?: Jwk[] };
  cache = { keys: json.keys ?? [], at: Date.now() };
  return cache.keys;
}

export interface FalWebhookHeaders {
  requestId: string | null;
  userId: string | null;
  timestamp: string | null;
  signature: string | null;
}

export function verifyFalSignature(rawBody: Uint8Array, h: FalWebhookHeaders, keys: Jwk[], nowS = Math.floor(Date.now() / 1000)): boolean {
  if (!h.requestId || !h.userId || !h.timestamp || !h.signature) return false;
  const ts = Number(h.timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowS - ts) > TOLERANCE_S) return false;
  if (!/^[0-9a-f]+$/i.test(h.signature)) return false;
  const bodyHash = createHash("sha256").update(rawBody).digest("hex");
  const message = Buffer.from([h.requestId, h.userId, h.timestamp, bodyHash].join("\n"), "utf8");
  const sig = Buffer.from(h.signature, "hex");
  for (const k of keys) {
    if (k.kty !== "OKP" || k.crv !== "Ed25519" || !k.x) continue;
    try {
      const key = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: k.x }, format: "jwk" });
      if (verify(null, message, key, sig)) return true;
    } catch {
      // malformed key: try the next one
    }
  }
  return false;
}
