/** Detect a file type from its first bytes. Never trust client-supplied MIME types. */
export type SniffedType =
  | "video/mp4" | "video/quicktime" | "video/webm" | "image/png" | "image/jpeg" | "image/webp"
  | "audio/mpeg" | "audio/wav" | "audio/mp4";

export function sniffMime(buf: Uint8Array): SniffedType | null {
  const b = buf;
  const ascii = (start: number, len: number) => String.fromCharCode(...b.slice(start, start + len));
  if (b.length >= 8 && b[0] === 0x89 && ascii(1, 3) === "PNG") return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "image/webp";
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WAVE") return "audio/wav";
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  if (b.length >= 3 && ascii(0, 3) === "ID3") return "audio/mpeg";
  if (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return "audio/mpeg";
  if (b.length >= 12 && ascii(4, 4) === "ftyp") {
    const brand = ascii(8, 4);
    if (brand === "qt  ") return "video/quicktime";
    if (brand.startsWith("M4A")) return "audio/mp4";
    return "video/mp4";
  }
  return null;
}

export const UPLOAD_RULES: Record<string, { mimes: SniffedType[]; maxBytes: number }> = {
  image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 25 * 1024 * 1024 },
  logo: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 10 * 1024 * 1024 },
  video: { mimes: ["video/mp4", "video/quicktime", "video/webm"], maxBytes: 500 * 1024 * 1024 },
  audio: { mimes: ["audio/mpeg", "audio/wav", "audio/mp4"], maxBytes: 100 * 1024 * 1024 },
};

const SAFE_EXT: Record<SniffedType, string> = {
  "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "image/png": "png", "image/jpeg": "jpg",
  "image/webp": "webp", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/mp4": "m4a",
};
export function extensionFor(mime: SniffedType): string {
  return SAFE_EXT[mime];
}
