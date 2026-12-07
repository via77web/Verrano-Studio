import { z } from "zod";
import { ApiError, dbError, json, parseBody, requireProject, route } from "@/lib/api";
import { DirectorError, runDirector } from "@/lib/director/director";
import { getTemplate, planFromTemplate, TEMPLATES } from "@/lib/director/templates";
import { finalisePlan, type ProductionPlan } from "@/lib/domain/plan";
import { AspectRatioSchema } from "@/lib/domain/cinematic";
import { planSceneToRow } from "@/lib/scenes";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

const Body = z.object({
  source: z.enum(["ai_director", "template"]),
  templateSlug: z.string().max(80).optional(),
  subject: z.string().max(300).default(""),
  replaceExisting: z.boolean().default(false),
});

export const POST = route<{ id: string }>(async (req, { supabase, user, params }) => {
  const project = await requireProject(supabase, params.id);
  const b = await parseBody(req, Body);

  const { count } = await supabase.from("scenes").select("id", { count: "exact", head: true }).eq("project_id", project.id);
  if ((count ?? 0) > 0 && !b.replaceExisting) throw new ApiError(409, "This project already has a storyboard. Confirm to replace it (a version is saved first).", "has_storyboard");

  let brand: { name: string; tone_of_voice: string | null; tagline: string | null; default_cta: string | null; primary_colors: string[] } | null = null;
  if (project.brand_kit_id) {
    const { data } = await supabase.from("brand_kits").select("name, tone_of_voice, tagline, default_cta, primary_colors").eq("id", project.brand_kit_id).maybeSingle();
    brand = data;
  }
  const template = b.templateSlug ? getTemplate(b.templateSlug) : undefined;
  if (b.templateSlug && !template) throw new ApiError(400, `Unknown template. Choose one of: ${TEMPLATES.map((t) => t.slug).join(", ")}`);
  const bible = project.visual_bible as { structureLock?: boolean; transformation_notes?: string };
  const transformation = bible.transformation_notes !== undefined || bible.structureLock !== undefined
    ? { structureLock: Boolean(bible.structureLock), notes: bible.transformation_notes } : null;

  let plan: ProductionPlan;
  if (b.source === "ai_director") {
    try {
      const run = await runDirector({
        brief: project.brief || project.name, targetSeconds: project.target_duration_s,
        aspectRatio: AspectRatioSchema.parse(project.aspect_ratio), videoType: template?.name,
        brand: brand ? { name: brand.name, tone: brand.tone_of_voice, tagline: brand.tagline, cta: brand.default_cta, colors: brand.primary_colors } : null,
        transformation,
        templateOutline: template ? template.scenes.map((s, i) => `${i + 1}. ${s.title}: ${s.purpose}`).join("\n") : null,
      });
      plan = run.plan;
      await createAdminClient().from("usage_logs").insert({
        workspace_id: project.workspace_id, project_id: project.id, service: "anthropic", operation: "director",
        quantity: run.usage.inputTokens + run.usage.outputTokens, unit: "token", cost_micros: run.usage.costMicros, metadata: run.usage,
      });
    } catch (e) {
      if (e instanceof DirectorError) throw new ApiError(e.code === "not_configured" ? 503 : 502, e.message, e.code);
      throw e;
    }
  } else {
    if (!template) throw new ApiError(400, "Choose a template");
    plan = finalisePlan(planFromTemplate(template, { subject: b.subject || project.name, brand: brand?.name, brief: project.brief, targetSeconds: project.target_duration_s }), project.target_duration_s, "template");
  }

  if (template) plan = { ...plan, template_slug: template.slug };

  // Snapshot the previous storyboard before replacing it
  if ((count ?? 0) > 0) {
    const { data: oldScenes } = await supabase.from("scenes").select("*").eq("project_id", project.id).order("position");
    const { data: last } = await supabase.from("project_versions").select("version").eq("project_id", project.id).order("version", { ascending: false }).limit(1);
    await supabase.from("project_versions").insert({
      project_id: project.id, version: (last?.[0]?.version ?? 0) + 1, label: "Before storyboard regeneration",
      snapshot: { plan: project.plan, scenes: oldScenes }, created_by: user.id,
    });
    const { error } = await supabase.from("scenes").delete().eq("project_id", project.id);
    if (error) dbError(error);
  }

  const rows = plan.scenes.map((s, i) => planSceneToRow(s, project.id, i));
  const { error: insErr } = await supabase.from("scenes").insert(rows);
  if (insErr) dbError(insErr);
  const visualBible = { ...project.visual_bible, ...plan.visual_bible };
  const { error: upErr } = await supabase.from("projects").update({ plan, plan_status: "draft", visual_bible: visualBible }).eq("id", project.id);
  if (upErr) dbError(upErr);
  return json({ plan });
}, { limit: 10 });
