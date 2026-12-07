import { z } from "zod";
import { json, parseBody, requireProject, route, dbError } from "@/lib/api";
import { ASPECT_RATIOS, QUALITY_TIERS } from "@/lib/domain/cinematic";
import { usdToMicros } from "@/lib/money";

const PatchSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  brief: z.string().trim().max(4000).optional(),
  targetDurationS: z.number().int().min(1).max(60).optional(),
  aspectRatio: z.enum(ASPECT_RATIOS).optional(),
  qualityTier: z.enum(QUALITY_TIERS).optional(),
  defaultModelId: z.string().max(200).nullable().optional(),
  brandKitId: z.uuid().nullable().optional(),
  spendLimitUsd: z.number().min(0).max(10_000).nullable().optional(),
  planStatus: z.enum(["draft", "approved"]).optional(),
  visualBible: z.object({
    palette: z.array(z.string().max(60)).max(20).optional(),
    materials: z.array(z.string().max(120)).max(20).optional(),
    environment: z.string().max(1000).optional(),
    subjects: z.array(z.string().max(200)).max(20).optional(),
    continuity_rules: z.array(z.string().max(300)).max(30).optional(),
    locked: z.array(z.string().max(120)).max(30).optional(),
    structureLock: z.boolean().optional(),
    transformation_notes: z.string().max(2000).optional(),
  }).optional(),
});

export const GET = route<{ id: string }>(async (_req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  return json({ project });
});

export const PATCH = route<{ id: string }>(async (req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  const b = await parseBody(req, PatchSchema);
  const patch: Record<string, unknown> = {};
  if (b.name !== undefined) patch.name = b.name;
  if (b.brief !== undefined) patch.brief = b.brief;
  if (b.targetDurationS !== undefined) patch.target_duration_s = b.targetDurationS;
  if (b.aspectRatio !== undefined) patch.aspect_ratio = b.aspectRatio;
  if (b.qualityTier !== undefined) patch.quality_tier = b.qualityTier;
  if (b.defaultModelId !== undefined) patch.default_model_id = b.defaultModelId;
  if (b.brandKitId !== undefined) patch.brand_kit_id = b.brandKitId;
  if (b.spendLimitUsd !== undefined) patch.spend_limit_micros = b.spendLimitUsd === null ? null : usdToMicros(b.spendLimitUsd);
  if (b.planStatus !== undefined) patch.plan_status = b.planStatus;
  if (b.visualBible !== undefined) patch.visual_bible = { ...project.visual_bible, ...b.visualBible };
  const { error } = await supabase.from("projects").update(patch).eq("id", project.id);
  if (error) dbError(error);
  return json({ ok: true });
});

export const DELETE = route<{ id: string }>(async (_req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  const { error } = await supabase.from("projects").delete().eq("id", project.id);
  if (error) dbError(error);
  return json({ ok: true });
});
