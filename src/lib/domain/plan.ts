import { z } from "zod";
import {
  CAMERA_MOVEMENTS, LENSES, LIGHTING_PRESETS, SHOT_TYPES, TRANSITIONS, VISUAL_STYLES, MAX_TIMELINE_MS,
} from "./cinematic";

/** Scene as produced by the director (LLM-facing: no numeric bounds, which structured outputs may not enforce). */
export const DirectorSceneSchema = z.object({
  title: z.string(),
  purpose: z.string(),
  duration_seconds: z.number(),
  shot: z.enum(SHOT_TYPES),
  camera_movement: z.enum(CAMERA_MOVEMENTS),
  lens: z.enum(LENSES),
  lighting: z.enum(LIGHTING_PRESETS),
  visual_description: z.string(),
  generation_prompt: z.string(),
  negative_prompt: z.string(),
  voiceover: z.string(),
  on_screen_text: z.string(),
  transition_out: z.enum(TRANSITIONS),
  uses_reference_image: z.boolean(),
});

export const DirectorOutputSchema = z.object({
  concept: z.string(),
  target_audience: z.string(),
  objective: z.string(),
  story_structure: z.string(),
  visual_direction: z.string(),
  style: z.enum(VISUAL_STYLES),
  colour_grading: z.string(),
  emotional_direction: z.string(),
  sound_design: z.string(),
  music_direction: z.string(),
  call_to_action: z.string(),
  visual_bible: z.object({
    palette: z.array(z.string()),
    materials: z.array(z.string()),
    environment: z.string(),
    subjects: z.array(z.string()),
    continuity_rules: z.array(z.string()),
  }),
  scenes: z.array(DirectorSceneSchema),
});
export type DirectorOutput = z.infer<typeof DirectorOutputSchema>;

/** Stored plan: validated + normalised. */
export const PlanSceneSchema = DirectorSceneSchema.extend({
  duration_seconds: z.number().min(0.5).max(60),
});
export const ProductionPlanSchema = DirectorOutputSchema.extend({
  scenes: z.array(PlanSceneSchema).min(1).max(24),
  target_duration_seconds: z.number().min(1).max(60),
  source: z.enum(["ai_director", "template"]),
  /** Template the plan was built from (or structured by), if any. */
  template_slug: z.string().max(80).optional(),
});
export type ProductionPlan = z.infer<typeof ProductionPlanSchema>;
export type PlanScene = z.infer<typeof PlanSceneSchema>;

const MIN_SCENE_S = 2;

/**
 * Make durations sum exactly to the target (in 0.5 s steps), keep every scene ≥ 2 s,
 * drop scenes that cannot fit, cap at 60 s. Pure and deterministic.
 */
export function normaliseSceneDurations<T extends { duration_seconds: number }>(scenes: T[], targetSeconds: number): T[] {
  const target = Math.min(Math.max(targetSeconds, 1), MAX_TIMELINE_MS / 1000);
  const maxScenes = Math.max(1, Math.floor(target / MIN_SCENE_S));
  const kept = scenes.slice(0, maxScenes);
  if (kept.length === 0) return kept;
  const raw = kept.map((s) => (Number.isFinite(s.duration_seconds) && s.duration_seconds > 0 ? s.duration_seconds : 1));
  const total = raw.reduce((a, b) => a + b, 0);
  const minEach = Math.min(MIN_SCENE_S, target / kept.length);
  // proportional scale in half-second units
  const halfUnits = Math.round(target * 2);
  let units = raw.map((d) => Math.max(Math.round(minEach * 2), Math.round((d / total) * halfUnits)));
  let diff = halfUnits - units.reduce((a, b) => a + b, 0);
  // distribute rounding difference over the longest (or shortest when adding) scenes
  let guard = 0;
  while (diff !== 0 && guard++ < 10_000) {
    const idx = diff > 0
      ? units.indexOf(Math.min(...units))
      : units.findIndex((u) => u === Math.max(...units) && u > Math.round(minEach * 2));
    if (idx < 0) break;
    units[idx] += diff > 0 ? 1 : -1;
    diff += diff > 0 ? -1 : 1;
  }
  units = units.map((u) => Math.max(1, u));
  return kept.map((s, i) => ({ ...s, duration_seconds: units[i] / 2 }));
}

/** Longest single generation we plan for; longer scenes become continuation shots. */
export const MAX_SINGLE_SHOT_S = 8;

/** Split scenes longer than MAX_SINGLE_SHOT_S into continuation parts (durations preserved exactly). */
export function splitLongScenes<T extends { duration_seconds: number; title: string; generation_prompt: string; transition_out: string }>(scenes: T[]): T[] {
  const out: T[] = [];
  for (const s of scenes) {
    if (s.duration_seconds <= MAX_SINGLE_SHOT_S) { out.push(s); continue; }
    const parts = Math.ceil(s.duration_seconds / MAX_SINGLE_SHOT_S);
    const halfUnits = Math.round(s.duration_seconds * 2);
    const base = Math.floor(halfUnits / parts);
    let rest = halfUnits - base * parts;
    for (let i = 0; i < parts; i++) {
      const units = base + (rest-- > 0 ? 1 : 0);
      out.push({
        ...s,
        title: `${s.title} (part ${i + 1}/${parts})`,
        duration_seconds: units / 2,
        generation_prompt: i === 0 ? s.generation_prompt : `${s.generation_prompt} Continuation of the previous shot: same subject, framing, lighting and camera direction.`,
        transition_out: i < parts - 1 ? "cut" : s.transition_out,
      });
    }
  }
  return out;
}

export function finalisePlan(out: DirectorOutput, targetSeconds: number, source: ProductionPlan["source"]): ProductionPlan {
  const scenes = splitLongScenes(normaliseSceneDurations(out.scenes, targetSeconds)).slice(0, 24);
  return ProductionPlanSchema.parse({ ...out, scenes, target_duration_seconds: targetSeconds, source });
}
