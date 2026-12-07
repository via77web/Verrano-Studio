import "server-only";
import { NextResponse } from "next/server";
import { z, type ZodType } from "zod";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/security/rate-limit";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code = "error", public details?: unknown) {
    super(message);
  }
}

export interface AuthedContext {
  supabase: SupabaseClient;
  user: User;
}

export function json<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

/** Map Postgres / PostgREST errors from our RPCs to user-facing errors. */
export function dbError(e: { message: string; code?: string; details?: string | null } | null | undefined, fallback = "Database error"): never {
  if (!e) throw new ApiError(500, fallback);
  if (e.code === "42501" || /forbidden|row-level security/i.test(e.message)) throw new ApiError(403, "You do not have access to this resource", "forbidden");
  if (e.details === "SPEND_LIMIT" || /spend limit/i.test(e.message)) throw new ApiError(402, "This would exceed the project's spending limit. Raise the limit to continue.", "spend_limit");
  if (e.details === "INSUFFICIENT_CREDITS" || /insufficient credits/i.test(e.message)) throw new ApiError(402, "Not enough credits for this generation.", "insufficient_credits");
  if (e.code === "PGRST116") throw new ApiError(404, "Not found", "not_found");
  if (e.code === "23505") throw new ApiError(409, "Already exists", "conflict");
  throw new ApiError(500, `${fallback}: ${e.message}`);
}

export async function parseBody<T extends ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "Request body must be JSON", "bad_json");
  }
  const r = schema.safeParse(raw);
  if (!r.success) throw new ApiError(400, "Invalid request", "validation", z.flattenError(r.error));
  return r.data;
}

type Handler<P> = (req: Request, ctx: AuthedContext & { params: P }) => Promise<Response>;

/** Authenticated route wrapper: session check, rate limit, consistent error responses. */
export function route<P = Record<string, string>>(handler: Handler<P>, opts: { limit?: number; windowMs?: number } = {}) {
  return async (req: Request, routeCtx: { params: Promise<P> }) => {
    try {
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new ApiError(401, "Please sign in", "unauthenticated");
      const rl = rateLimit(`${user.id}:${new URL(req.url).pathname}:${req.method}`, opts.limit ?? 120, opts.windowMs ?? 60_000);
      if (!rl.ok) return json({ error: "Too many requests", code: "rate_limited" }, { status: 429, headers: { "Retry-After": String(rl.retryAfterS) } });
      return await handler(req, { supabase, user, params: await routeCtx.params });
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.message, code: e.code, details: e.details }, { status: e.status });
      console.error(e);
      return json({ error: "Something went wrong. Please try again.", code: "internal" }, { status: 500 });
    }
  };
}

export async function requireProject(supabase: SupabaseClient, projectId: string) {
  if (!z.uuid().safeParse(projectId).success) throw new ApiError(400, "Invalid project id");
  const { data, error } = await supabase.from("projects").select("*").eq("id", projectId).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, "Project not found", "not_found");
  return data as ProjectRow;
}

export interface ProjectRow {
  id: string; workspace_id: string; name: string; brief: string; target_duration_s: number; aspect_ratio: string;
  quality_tier: string; default_model_id: string | null; brand_kit_id: string | null; template_id: string | null;
  plan: unknown; plan_status: string; visual_bible: Record<string, unknown>; spend_limit_micros: number | null;
  created_at: string; updated_at: string;
}
