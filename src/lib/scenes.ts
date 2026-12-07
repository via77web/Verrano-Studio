import { z } from "zod";
import { CAMERA_MOVEMENTS, LENSES, LIGHTING_PRESETS, SHOT_TYPES, TRANSITIONS, VISUAL_STYLES } from "@/lib/domain/cinematic";
import type { PlanScene } from "@/lib/domain/plan";

export function planSceneToRow(s: PlanScene, projectId: string, position: number) {
  return {
    project_id: projectId,
    position,
    title: s.title.slice(0, 200),
    duration_ms: Math.round(s.duration_seconds * 1000),
    mode: "text_to_video" as const,
    visual_description: s.visual_description,
    prompt: s.generation_prompt,
    negative_prompt: s.negative_prompt,
    camera: { movement: s.camera_movement, lens: s.lens, shot: s.shot },
    lighting: s.lighting,
    voiceover: s.voiceover || null,
    on_screen_text: s.on_screen_text || null,
    transition: s.transition_out,
  };
}

/** Editable scene fields (storyboard card). */
export const ScenePatchSchema = z.object({
  title: z.string().max(200).optional(),
  durationMs: z.number().int().min(500).max(60_000).optional(),
  mode: z.enum(["text_to_video", "image_to_video"]).optional(),
  visualDescription: z.string().max(4000).optional(),
  prompt: z.string().max(4000).optional(),
  negativePrompt: z.string().max(1000).optional(),
  camera: z.object({ movement: z.enum(CAMERA_MOVEMENTS), lens: z.enum(LENSES), shot: z.enum(SHOT_TYPES) }).partial().optional(),
  lighting: z.enum(LIGHTING_PRESETS).nullable().optional(),
  style: z.enum(VISUAL_STYLES).nullable().optional(),
  voiceover: z.string().max(2000).nullable().optional(),
  onScreenText: z.string().max(300).nullable().optional(),
  transition: z.enum(TRANSITIONS).optional(),
  modelId: z.string().max(200).nullable().optional(),
  firstFrameAssetId: z.uuid().nullable().optional(),
  lastFrameAssetId: z.uuid().nullable().optional(),
  referenceAssetIds: z.array(z.uuid()).max(8).optional(),
  lockedElements: z.array(z.string().max(120)).max(20).optional(),
  selectedVariationId: z.uuid().nullable().optional(),
});
export type ScenePatch = z.infer<typeof ScenePatchSchema>;

export function scenePatchToRow(p: ScenePatch): Record<string, unknown> {
  const map: [keyof ScenePatch, string][] = [
    ["title", "title"], ["durationMs", "duration_ms"], ["mode", "mode"], ["visualDescription", "visual_description"],
    ["prompt", "prompt"], ["negativePrompt", "negative_prompt"], ["camera", "camera"], ["lighting", "lighting"], ["style", "style"],
    ["voiceover", "voiceover"], ["onScreenText", "on_screen_text"], ["transition", "transition"], ["modelId", "model_id"],
    ["firstFrameAssetId", "first_frame_asset_id"], ["lastFrameAssetId", "last_frame_asset_id"],
    ["referenceAssetIds", "reference_asset_ids"], ["lockedElements", "locked_elements"], ["selectedVariationId", "selected_variation_id"],
  ];
  const row: Record<string, unknown> = {};
  for (const [k, col] of map) if (p[k] !== undefined) row[col] = p[k];
  return row;
}
