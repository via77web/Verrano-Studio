import { lookup } from "node:dns/promises";
import { createWriteStream } from "node:fs";
import { isIP } from "node:net";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export class UnsafeUrlError extends Error {}

function hostAllowed(host: string, allow: string[]): boolean {
  const h = host.toLowerCase();
  return allow.some((a) => h === a || h.endsWith(`.${a}`));
}

export function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::") return true;
    if (v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80")) return true;
    if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
    return false;
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/** Validate an external URL: https, allow-listed host, public IPs only. */
export async function assertSafeUrl(raw: string, allowHosts: string[]): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new UnsafeUrlError("Malformed URL"); }
  if (u.protocol !== "https:") throw new UnsafeUrlError("Only https URLs are allowed");
  if (u.username || u.password) throw new UnsafeUrlError("Credentials in URL are not allowed");
  if (u.port && u.port !== "443") throw new UnsafeUrlError("Non-standard port");
  const extra = (process.env.RESULT_HOST_ALLOWLIST ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!hostAllowed(u.hostname, [...allowHosts, ...extra])) throw new UnsafeUrlError(`Host ${u.hostname} is not allow-listed`);
  if (isIP(u.hostname)) throw new UnsafeUrlError("IP literal hosts are not allowed");
  const addrs = await lookup(u.hostname, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) throw new UnsafeUrlError("Host resolves to a private address");
  return u;
}

/** Download to a file with redirect re-validation, size cap and timeout. */
export async function safeDownload(raw: string, dest: string, opts: { allowHosts: string[]; maxBytes: number; timeoutMs?: number }): Promise<{ bytes: number; contentType: string | null }> {
  let url = await assertSafeUrl(raw, opts.allowHosts);
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 300_000);
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, { redirect: "manual", signal });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new UnsafeUrlError("Redirect without location");
      url = await assertSafeUrl(new URL(loc, url).toString(), opts.allowHosts);
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`Download failed with HTTP ${res.status}`);
    const declared = Number(res.headers.get("content-length") ?? "0");
    if (declared > opts.maxBytes) throw new UnsafeUrlError(`File too large (${declared} bytes)`);
    let bytes = 0;
    const limited = Readable.fromWeb(res.body as import("node:stream/web").ReadableStream).on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > opts.maxBytes) limited.destroy(new UnsafeUrlError("File exceeds size limit"));
    });
    await pipeline(limited, createWriteStream(dest));
    return { bytes, contentType: res.headers.get("content-type") };
  }
  throw new UnsafeUrlError("Too many redirects");
}
