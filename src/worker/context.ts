import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";

export const MEDIA_BUCKET = "media";

export interface WorkerContext {
  db: SupabaseClient;
  workerId: string;
  fontFile: string;
  log: (level: "info" | "warn" | "error", msg: string, meta?: Record<string, unknown>) => void;
}

export function createWorkerContext(): WorkerContext {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Worker needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  return {
    db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }),
    workerId: `${process.env.HOSTNAME ?? "worker"}-${process.pid}`,
    fontFile: resolveFont(),
    log: (level, msg, meta) => {
      const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...meta });
      if (level === "error") console.error(line); else console.log(line);
    },
  };
}

const FONT_CANDIDATES = [
  "/usr/share/fonts/opentype/inter/Inter-SemiBold.otf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
  "/System/Library/Fonts/Supplemental/Arial.ttf",
  "/Library/Fonts/Arial.ttf",
  "C:\\Windows\\Fonts\\arialbd.ttf",
  "C:\\Windows\\Fonts\\arial.ttf",
];

/** FONT_FILE if set, otherwise the first common system font found (Linux, macOS, Windows). */
function resolveFont(): string {
  if (process.env.FONT_FILE) {
    if (!existsSync(process.env.FONT_FILE)) throw new Error(`FONT_FILE not found: ${process.env.FONT_FILE}`);
    return process.env.FONT_FILE;
  }
  const hit = FONT_CANDIDATES.find((f) => existsSync(f));
  if (!hit) throw new Error("No font found for on-screen text. Set FONT_FILE to a .ttf or .otf file.");
  return hit;
}

export async function uploadFile(db: SupabaseClient, path: string, file: string, contentType: string): Promise<number> {
  const size = statSync(file).size;
  // Buffers are fine for clips and exports (≤ a few hundred MB). Resumable TUS uploads are a Phase 2 item.
  const body = await readFile(file);
  const { error } = await db.storage.from(MEDIA_BUCKET).upload(path, body, { contentType, upsert: true });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  return size;
}

export async function signedUrl(db: SupabaseClient, path: string, expiresInS = 3600): Promise<string> {
  const { data, error } = await db.storage.from(MEDIA_BUCKET).createSignedUrl(path, expiresInS);
  if (error || !data) throw new Error(`Could not sign ${path}: ${error?.message}`);
  return data.signedUrl;
}

export async function downloadTo(db: SupabaseClient, path: string, dest: string): Promise<void> {
  const { data, error } = await db.storage.from(MEDIA_BUCKET).download(path);
  if (error || !data) throw new Error(`Could not download ${path}: ${error?.message}`);
  const { writeFile } = await import("node:fs/promises");
  await writeFile(dest, Buffer.from(await data.arrayBuffer()));
}
