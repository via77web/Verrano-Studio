import { describe, expect, it } from "vitest";
import { sniffMime } from "@/lib/security/sniff";
import { assertSafeUrl, isPrivateAddress, UnsafeUrlError } from "@/lib/security/safe-fetch";
import { rateLimit } from "@/lib/security/rate-limit";

const bytes = (...xs: (number | string)[]) => new Uint8Array(xs.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x])));

describe("sniffMime", () => {
  it("detects by magic bytes", () => {
    expect(sniffMime(bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffMime(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffMime(bytes("RIFF", 0, 0, 0, 0, "WEBP"))).toBe("image/webp");
    expect(sniffMime(bytes(0, 0, 0, 0x20, "ftyp", "isom"))).toBe("video/mp4");
    expect(sniffMime(bytes(0, 0, 0, 0x20, "ftyp", "qt  "))).toBe("video/quicktime");
    expect(sniffMime(bytes("ID3", 4, 0))).toBe("audio/mpeg");
  });
  it("rejects HTML or scripts disguised as media", () => {
    expect(sniffMime(bytes("<html><script>"))).toBeNull();
    expect(sniffMime(bytes("%PDF-1.7 xxxxx"))).toBeNull();
  });
});

describe("SSRF protection", () => {
  it("classifies private addresses", () => {
    for (const ip of ["10.0.0.1", "127.0.0.1", "169.254.169.254", "172.20.1.1", "192.168.1.1", "100.64.0.1", "::1", "fd00::1", "::ffff:10.0.0.1"]) expect(isPrivateAddress(ip)).toBe(true);
    for (const ip of ["8.8.8.8", "172.32.0.1", "2606:4700::1"]) expect(isPrivateAddress(ip)).toBe(false);
  });
  it("rejects non-https, credentials, ports, IP literals and unlisted hosts before any DNS lookup", async () => {
    for (const u of ["http://v3.fal.media/x.mp4", "https://a:b@v3.fal.media/x", "https://v3.fal.media:8443/x", "https://evil.example/x.mp4", "https://fal.media.evil.example/x", "https://169.254.169.254/latest"]) {
      await expect(assertSafeUrl(u, ["fal.media"])).rejects.toBeInstanceOf(UnsafeUrlError);
    }
  });
});

describe("rateLimit", () => {
  it("allows up to the limit per window", () => {
    const k = `t-${Math.random()}`;
    for (let i = 0; i < 3; i++) expect(rateLimit(k, 3, 1000, 0).ok).toBe(true);
    expect(rateLimit(k, 3, 1000, 10).ok).toBe(false);
    expect(rateLimit(k, 3, 1000, 1500).ok).toBe(true);
  });
});
