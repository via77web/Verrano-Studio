import { z } from "zod";
import { json, parseBody, route, dbError } from "@/lib/api";
import { currentWorkspace } from "@/lib/workspace";
import { ASPECT_RATIOS, QUALITY_TIERS } from "@/lib/domain/cinematic";
import { usdToMicros } from "@/lib/money";

const CreateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  brief: z.string().trim().max(4000).default(""),
  targetDurationS: z.number().int().min(1).max(60),
  aspectRatio: z.enum(ASPECT_RATIOS),
  qualityTier: z.enum(QUALITY_TIERS).default("balanced"),
  brandKitId: z.uuid().nullable().default(null),
  spendLimitUsd: z.number().min(0).max(10_000).nullable().default(null),
  transformation: z.object({ structureLock: z.boolean(), notes: z.string().max(2000).default("") }).nullable().default(null),
});

export const GET = route(async (_req, { supabase, user }) => {
  const ws = await currentWorkspace(supabase, user);
  const { data, error } = await supabase.from("projects")
    .select("id, name, brief, target_duration_s, aspect_ratio, quality_tier, plan_status, updated_at")
    .eq("workspace_id", ws.id).order("updated_at", { ascending: false }).limit(200);
  if (error) dbError(error);
  return json({ projects: data });
});

export const POST = route(async (req, { supabase, user }) => {
  const body = await parseBody(req, CreateSchema);
  const ws = await currentWorkspace(supabase, user);
  const bible = body.transformation ? { structureLock: body.transformation.structureLock, transformation_notes: body.transformation.notes } : {};
  const { data, error } = await supabase.from("projects").insert({
    workspace_id: ws.id, name: body.name, brief: body.brief, target_duration_s: body.targetDurationS,
    aspect_ratio: body.aspectRatio, quality_tier: body.qualityTier, brand_kit_id: body.brandKitId,
    spend_limit_micros: body.spendLimitUsd === null ? null : usdToMicros(body.spendLimitUsd),
    visual_bible: bible, created_by: user.id,
  }).select("id").single();
  if (error) dbError(error);
  return json({ id: data.id }, { status: 201 });
}, { limit: 30 });
