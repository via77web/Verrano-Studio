import { z } from "zod";
import { ApiError, json, parseBody, route } from "@/lib/api";
import { DirectorError, enhancePrompt, ENHANCE_MODES, type EnhanceMode } from "@/lib/director/director";

const Body = z.object({
  prompt: z.string().min(3).max(4000),
  mode: z.enum(Object.keys(ENHANCE_MODES) as [EnhanceMode, ...EnhanceMode[]]),
  modelHint: z.string().max(200).default("general text-to-video model"),
});

export const POST = route(async (req) => {
  const b = await parseBody(req, Body);
  try {
    const r = await enhancePrompt(b.prompt, b.mode, b.modelHint);
    return json(r);
  } catch (e) {
    if (e instanceof DirectorError) throw new ApiError(e.code === "not_configured" ? 503 : 502, e.message, e.code);
    throw e;
  }
}, { limit: 30 });
