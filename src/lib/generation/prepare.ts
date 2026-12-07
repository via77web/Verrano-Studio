import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError, dbError, type ProjectRow } from "@/lib/api";
import { ModelPricingSchema, estimateSceneMicros } from "@/lib/cost/estimate";
import { routeScene, type Candidate, type RouteChoice } from "@/lib/providers/router";
import { availableModelCapabilities, getProvider } from "@/lib/providers/registry";
import { buildGenerationPrompt, type VisualBible } from "@/lib/director/prompt-builder";
import { AspectRatioSchema, CameraSchema, type QualityTier, type LightingPreset, type VisualStyle } from "@/lib/domain/cinematic";
import type { GenerationPayload } from "@/worker/generation";

export interface SceneRow {
  id: string; project_id: string; position: number; title: string; duration_ms: number; mode: "text_to_video" | "image_to_video";
  visual_description: string; prompt: string; negative_prompt: string; camera: Record<string, unknown>; lighting: string | null;
  style: string | null; voiceover: string | null; on_screen_text: string | null; transition: string; model_id: string | null;
  first_frame_asset_id: string | null; last_frame_asset_id: string | null; reference_asset_ids: string[];
  selected_variation_id: string | null; locked_elements: string[];
}

export interface PreparedScene {
  scene: SceneRow;
  route: RouteChoice;
  prompt: string;
  negativePrompt: string;
  estimateMicros: number;
  payload: GenerationPayload;
}

export async function loadCandidates(supabase: SupabaseClient): Promise<Candidate[]> {
  const { data, error } = await supabase.from("ai_models").select("id, enabled, pricing, ai_providers!inner(enabled)").eq("enabled", true);
  if (error) dbError(error);
  const caps = availableModelCapabilities();
  const out: Candidate[] = [];
  for (const row of data ?? []) {
    const providerEnabled = (row as unknown as { ai_providers: { enabled: boolean } }).ai_providers.enabled;
    const cap = caps.find((c) => c.modelId === row.id);
    const pricing = ModelPricingSchema.safeParse(row.pricing);
    if (cap && providerEnabled && pricing.success) out.push({ cap, pricing: pricing.data });
  }
  return out;
}

export async function prepareScenes(
  supabase: SupabaseClient,
  project: ProjectRow,
  sceneIds: string[],
  opts: { variations?: number; seed?: number } = {},
): Promise<PreparedScene[]> {
  const { data: scenes, error } = await supabase.from("scenes").select("*").eq("project_id", project.id).in("id", sceneIds).order("position");
  if (error) dbError(error);
  if (!scenes?.length) throw new ApiError(400, "No scenes selected");
  const candidates = await loadCandidates(supabase);
  if (!candidates.length) throw new ApiError(503, "No video model is available. Add FAL_KEY (or enable the dev test provider for local testing).", "no_models");

  const tier = project.quality_tier as QualityTier;
  const aspect = AspectRatioSchema.parse(project.aspect_ratio);
  const bible = (project.visual_bible ?? {}) as VisualBible;
  const plan = (project.plan ?? {}) as { style?: VisualStyle };

  const frameIds = (scenes as SceneRow[]).flatMap((s) => [s.first_frame_asset_id, s.last_frame_asset_id]).filter((x): x is string => Boolean(x));
  const videoFrames = new Set<string>();
  if (frameIds.length) {
    const { data: kinds, error: kErr } = await supabase.from("media_assets").select("id, kind").in("id", frameIds);
    if (kErr) dbError(kErr);
    for (const k of kinds ?? []) if (k.kind === "video") videoFrames.add(k.id as string);
  }

  return (scenes as SceneRow[]).map((scene) => {
    if (scene.mode === "image_to_video" && !scene.first_frame_asset_id) {
      throw new ApiError(400, `Scene ${scene.position + 1} ("${scene.title}") needs a photo or clip. Open the scene and add one.`, "missing_image");
    }
    const camera = CameraSchema.partial().safeParse(scene.camera);
    let route: RouteChoice;
    try {
      route = routeScene({
        mode: scene.mode, sceneDurationS: scene.duration_ms / 1000, aspectRatio: aspect, tier,
        wantAudio: tier === "cinematic", exportResolution: "1080p",
        customModelId: scene.model_id ?? (tier === "custom" ? project.default_model_id : null),
        needsLastFrame: Boolean(scene.last_frame_asset_id),
      }, candidates);
    } catch (e) {
      throw new ApiError(400, `Scene ${scene.position + 1}: ${(e as Error).message}`, "no_route");
    }
    const usesClip = [scene.first_frame_asset_id, scene.last_frame_asset_id].some((id) => id && videoFrames.has(id));
    if (usesClip && !route.model.localOnly) {
      throw new ApiError(400, `Scene ${scene.position + 1} ("${scene.title}") uses a video clip, which only the free "Photo and clip motion" model can use. Pick that model or use a photo.`, "clip_needs_local");
    }
    const { prompt, negativePrompt } = buildGenerationPrompt({
      basePrompt: scene.prompt || scene.visual_description,
      camera: camera.success ? camera.data : undefined,
      lighting: (scene.lighting as LightingPreset | null) ?? null,
      style: (scene.style as VisualStyle | null) ?? plan.style ?? null,
      bible: { ...bible, locked: [...(bible.locked ?? []), ...scene.locked_elements] },
      negativePrompt: scene.negative_prompt,
      providerId: route.model.providerId,
      modelId: route.model.modelId,
    });
    if (prompt.trim().length < 3) throw new ApiError(400, `Scene ${scene.position + 1} needs a prompt`);
    const provider = getProvider(route.model.providerId);
    const input = {
      modelId: route.model.modelId, prompt, negativePrompt, durationS: route.generatedDurationS, aspectRatio: aspect,
      resolution: route.resolution, generateAudio: route.withAudio, motion: camera.success ? camera.data.movement : undefined, ...(opts.seed !== undefined && route.model.seed ? { seed: opts.seed } : {}),
    };
    const providerRequest = provider.buildRequest({
      ...input,
      firstFrameUrl: scene.first_frame_asset_id ? "<signed-url>" : undefined,
      lastFrameUrl: scene.last_frame_asset_id ? "<signed-url>" : undefined,
    });
    const pricing = candidates.find((c) => c.cap.modelId === route.model.modelId)!.pricing;
    const estimateMicros = estimateSceneMicros({ pricing, generatedSeconds: route.generatedDurationS, resolution: route.resolution, withAudio: route.withAudio });
    return {
      scene, route, prompt, negativePrompt, estimateMicros,
      payload: {
        input, firstFrameAssetId: scene.first_frame_asset_id, lastFrameAssetId: scene.last_frame_asset_id,
        perSecondMicros: route.perSecondMicros, providerRequest, reframed: route.reframed,
      },
    };
  });
}
