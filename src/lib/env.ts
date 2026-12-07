import { z } from "zod";

/** Public (browser-safe) configuration. */
export function publicEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see .env.example).");
  }
  return { supabaseUrl: url, supabaseKey: key };
}

const ServerEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, "SUPABASE_SERVICE_ROLE_KEY is required for the worker and webhooks"),
});

/** Server-only secrets. Never import from client components. */
export function serviceRoleKey(): string {
  return ServerEnvSchema.parse(process.env).SUPABASE_SERVICE_ROLE_KEY;
}

export function publicWebhookBase(): string | null {
  const v = process.env.PUBLIC_WEBHOOK_BASE_URL;
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

export const MEDIA_BUCKET = "media";
