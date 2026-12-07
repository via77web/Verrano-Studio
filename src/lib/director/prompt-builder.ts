import {
  CAMERA_PROMPTS, LENS_PROMPTS, LIGHTING_PROMPTS, STYLE_PROMPTS,
  type Camera, type LightingPreset, type VisualStyle, type AdvancedLook,
} from "@/lib/domain/cinematic";

export interface VisualBible {
  palette?: string[];
  materials?: string[];
  environment?: string;
  subjects?: string[];
  continuity_rules?: string[];
  /** Elements the user locked; they must not change between scenes. */
  locked?: string[];
  structureLock?: boolean;
}

export interface PromptParts {
  basePrompt: string;
  camera?: Partial<Camera>;
  lighting?: LightingPreset | null;
  style?: VisualStyle | null;
  look?: Partial<AdvancedLook>;
  bible?: VisualBible;
  negativePrompt?: string;
  providerId: string;
  modelId: string;
}

const DEFAULT_NEGATIVE = "blurry, distorted geometry, warped lines, flicker, watermark, text artifacts, extra limbs, low quality";

function lookPhrases(look: Partial<AdvancedLook> | undefined): string[] {
  if (!look) return [];
  const out: string[] = [];
  if (look.depthOfField === "shallow") out.push("shallow depth of field");
  if (look.depthOfField === "deep") out.push("deep focus, everything sharp");
  if ((look.filmGrain ?? 0) > 0.3) out.push("subtle film grain");
  if ((look.contrast ?? 0) > 0.3) out.push("high contrast");
  if ((look.contrast ?? 0) < -0.3) out.push("soft low contrast");
  if ((look.saturation ?? 0) > 0.3) out.push("rich saturated colour");
  if ((look.saturation ?? 0) < -0.3) out.push("muted desaturated palette");
  if ((look.exposure ?? 0) > 0.3) out.push("bright airy exposure");
  if ((look.exposure ?? 0) < -0.3) out.push("low-key moody exposure");
  if (look.colourTemperatureK && look.colourTemperatureK < 4500) out.push("warm colour temperature");
  if (look.colourTemperatureK && look.colourTemperatureK > 6500) out.push("cool colour temperature");
  return out;
}

/**
 * Compose the final provider prompt. Cinematic controls are written into the prompt because none
 * of the Phase 1 models expose native camera/lens parameters. Never adds on-screen text instructions:
 * brand text is rendered deterministically by FFmpeg.
 */
export function buildGenerationPrompt(p: PromptParts): { prompt: string; negativePrompt: string } {
  const segments: string[] = [p.basePrompt.trim().replace(/\s+/g, " ")];
  const cam: string[] = [];
  if (p.camera?.movement) cam.push(CAMERA_PROMPTS[p.camera.movement]);
  if (p.camera?.lens) cam.push(LENS_PROMPTS[p.camera.lens]);
  if (p.camera?.shot) cam.push(`${p.camera.shot.replace(/_/g, " ")} shot`);
  if (cam.length) segments.push(`Camera: ${cam.join(", ")}.`);
  if (p.lighting) segments.push(`Lighting: ${LIGHTING_PROMPTS[p.lighting]}.`);
  const look = [p.style ? STYLE_PROMPTS[p.style] : null, ...lookPhrases(p.look)].filter(Boolean);
  if (look.length) segments.push(`Look: ${look.join(", ")}.`);

  const b = p.bible;
  if (b) {
    if (b.environment) segments.push(`Setting: ${b.environment}.`);
    if (b.materials?.length) segments.push(`Materials: ${b.materials.join(", ")}.`);
    if (b.palette?.length) segments.push(`Colour palette: ${b.palette.join(", ")}.`);
    const rules = [...(b.continuity_rules ?? []), ...(b.locked ?? []).map((l) => `keep ${l} exactly unchanged`)];
    if (b.structureLock) rules.push("preserve the exact room geometry, window and door positions, appliances, handles, furniture placement and camera composition; only the specified surface finishes change");
    if (rules.length) segments.push(`Continuity: ${rules.join("; ")}.`);
  }
  segments.push("No on-screen text or logos.");

  let prompt = segments.join(" ");
  // Kling performs best with concise prompts; keep within ~2,000 chars for all providers.
  const limit = p.modelId.includes("kling") ? 1800 : 2400;
  if (prompt.length > limit) prompt = prompt.slice(0, limit - 1).replace(/\s+\S*$/, "") + ".";

  const negatives = [p.negativePrompt?.trim(), DEFAULT_NEGATIVE].filter(Boolean).join(", ");
  return { prompt, negativePrompt: negatives.slice(0, 1000) };
}
