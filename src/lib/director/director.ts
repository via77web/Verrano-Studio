import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { DirectorOutputSchema, finalisePlan, type ProductionPlan } from "@/lib/domain/plan";
import type { AspectRatio } from "@/lib/domain/cinematic";
import { freeLocalMode } from "@/lib/free-mode";

export const DIRECTOR_MODEL = "claude-opus-5-5";

// Claude Opus 5.5 list price (verified via Anthropic docs, 2026-11): $4 / $20 per million tokens.
const INPUT_MICROS_PER_TOKEN = 4;
const OUTPUT_MICROS_PER_TOKEN = 20;

export class DirectorError extends Error {
  constructor(message: string, public readonly code: "not_configured" | "refused" | "invalid_output" | "api_error") {
    super(message);
  }
}

export function directorConfigured(): boolean {
  return !freeLocalMode() && Boolean(process.env.ANTHROPIC_API_KEY);
}

export interface DirectorBrief {
  brief: string;
  targetSeconds: number;
  aspectRatio: AspectRatio;
  videoType?: string;
  brand?: { name: string; tone?: string | null; tagline?: string | null; cta?: string | null; colors?: string[] } | null;
  transformation?: { structureLock: boolean; notes?: string } | null;
  templateOutline?: string | null;
}

const SYSTEM = `You are the AI Director of VERRANO, a professional AI filmmaking studio.
Turn the client's brief into a production plan that an AI video model can execute shot by shot.

Rules:
- Scene durations must add up to the requested total. Prefer 3–8 second shots; each shot is generated separately.
- Write each generation_prompt as one self-contained paragraph for a text-to-video model: subject, environment,
  subject motion, camera movement, lens, lighting, composition, materials and textures, mood. Repeat the key
  visual identity (materials, palette, environment) in every prompt so shots stay consistent.
- Never ask the video model to render words, logos, prices, phone numbers or URLs. Put any on-screen words in
  on_screen_text; they are added later as crisp graphics.
- For before-and-after transformations: before and after shots use the same camera position and framing; only
  the specified surfaces, materials or colours change. State that geometry, windows, doors, appliances, handles
  and furniture stay exactly where they are.
- End with a branded closing shot that leaves clean negative space for the logo and call to action.
- Voiceover lines must fit the scene duration (about 2.5 words per second).
- Use British English spelling.`;

function userPrompt(b: DirectorBrief): string {
  const lines = [
    `Brief: ${b.brief}`,
    `Total duration: ${b.targetSeconds} seconds`,
    `Aspect ratio: ${b.aspectRatio}`,
  ];
  if (b.videoType) lines.push(`Video type: ${b.videoType}`);
  if (b.brand) {
    lines.push(`Brand: ${b.brand.name}${b.brand.tagline ? ` — tagline "${b.brand.tagline}"` : ""}`);
    if (b.brand.tone) lines.push(`Brand tone of voice: ${b.brand.tone}`);
    if (b.brand.cta) lines.push(`Default call to action: ${b.brand.cta}`);
    if (b.brand.colors?.length) lines.push(`Brand colours: ${b.brand.colors.join(", ")}`);
  }
  if (b.transformation) {
    lines.push(`This is a before-and-after transformation video. Structure lock: ${b.transformation.structureLock ? "ON — composition must not change" : "off"}.`);
    if (b.transformation.notes) lines.push(`Transformation details: ${b.transformation.notes}`);
  }
  if (b.templateOutline) lines.push(`Follow this scene structure where it fits:\n${b.templateOutline}`);
  return lines.join("\n");
}

export interface DirectorRun {
  plan: ProductionPlan;
  usage: { inputTokens: number; outputTokens: number; costMicros: number; model: string };
}

export async function runDirector(b: DirectorBrief, client?: Anthropic): Promise<DirectorRun> {
  if (freeLocalMode() && !client) throw new DirectorError("The AI Director is switched off in the free local version. Start from a template.", "not_configured");
  if (!directorConfigured() && !client) throw new DirectorError("The AI Director needs ANTHROPIC_API_KEY. Start from a template instead, or add the key.", "not_configured");
  const anthropic = client ?? new Anthropic();
  let response;
  try {
    response = await anthropic.messages.parse({
      model: DIRECTOR_MODEL,
      max_tokens: 16000,
      output_config: { format: zodOutputFormat(DirectorOutputSchema), effort: "medium" },
      system: SYSTEM,
      messages: [{ role: "user", content: userPrompt(b) }],
    });
  } catch (e) {
    if (e instanceof Anthropic.APIError) throw new DirectorError(`AI Director request failed (${e.status ?? "network"}): ${e.message}`, "api_error");
    throw e;
  }
  if (response.stop_reason === "refusal") {
    throw new DirectorError("The AI Director declined this brief. Please rephrase it.", "refused");
  }
  if (!response.parsed_output) throw new DirectorError("The AI Director returned an incomplete plan. Try again.", "invalid_output");
  const plan = finalisePlan(response.parsed_output, b.targetSeconds, "ai_director");
  const inputTokens = response.usage.input_tokens;
  const outputTokens = response.usage.output_tokens;
  return {
    plan,
    usage: { inputTokens, outputTokens, model: DIRECTOR_MODEL, costMicros: inputTokens * INPUT_MICROS_PER_TOKEN + outputTokens * OUTPUT_MICROS_PER_TOKEN },
  };
}

export const ENHANCE_MODES = {
  improve: "Improve clarity and visual specificity.",
  cinematic: "Make it cinematic: motivated camera movement, lens, lighting and composition.",
  realism: "Increase photorealism: physically plausible light, materials, motion and scale.",
  luxury: "Luxury commercial: premium materials, refined styling, immaculate lighting.",
  product: "Product advertising: hero framing, controlled reflections, crisp detail.",
  architectural: "Architectural visualisation: corrected verticals, accurate geometry, natural light.",
  exact_composition: "Maintain exact composition: state that geometry, layout and camera position must not change.",
  temporal: "Improve temporal consistency: steady motion, no morphing, consistent identity across frames.",
} as const;
export type EnhanceMode = keyof typeof ENHANCE_MODES;

export async function enhancePrompt(prompt: string, mode: EnhanceMode, modelHint: string, client?: Anthropic): Promise<{ prompt: string; costMicros: number }> {
  if (freeLocalMode() && !client) throw new DirectorError("Prompt enhancement is switched off in the free local version.", "not_configured");
  if (!directorConfigured() && !client) throw new DirectorError("Prompt enhancement needs ANTHROPIC_API_KEY.", "not_configured");
  const anthropic = client ?? new Anthropic();
  const response = await anthropic.messages.create({
    model: DIRECTOR_MODEL,
    max_tokens: 2000,
    output_config: { effort: "low" },
    system: "You rewrite prompts for AI video generation models. Reply with the rewritten prompt only: one paragraph, no preamble, no quotes, no on-screen text or logos.",
    messages: [{ role: "user", content: `Target model: ${modelHint}\nInstruction: ${ENHANCE_MODES[mode]}\nPrompt:\n${prompt}` }],
  });
  if (response.stop_reason === "refusal") throw new DirectorError("The request was declined. Please rephrase.", "refused");
  const text = response.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("").trim();
  if (!text) throw new DirectorError("Empty response from the prompt assistant.", "invalid_output");
  return { prompt: text, costMicros: response.usage.input_tokens * INPUT_MICROS_PER_TOKEN + response.usage.output_tokens * OUTPUT_MICROS_PER_TOKEN };
}
