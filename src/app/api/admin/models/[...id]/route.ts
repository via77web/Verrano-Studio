import { z } from "zod";
import { ApiError, dbError, json, parseBody, route } from "@/lib/api";
import { ModelPricingSchema } from "@/lib/cost/estimate";

const Body = z.object({ enabled: z.boolean().optional(), pricing: ModelPricingSchema.optional(), pricingSource: z.string().max(300).optional() });

export const PATCH = route<{ id: string[] }>(async (req, { supabase, params }) => {
  const b = await parseBody(req, Body);
  const id = params.id.map(decodeURIComponent).join("/");
  const patch: Record<string, unknown> = {};
  if (b.enabled !== undefined) patch.enabled = b.enabled;
  if (b.pricing) { patch.pricing = b.pricing; patch.pricing_verified_at = new Date().toISOString().slice(0, 10); }
  if (b.pricingSource) patch.pricing_source = b.pricingSource;
  const { data, error } = await supabase.from("ai_models").update(patch).eq("id", id).select("id");
  if (error) dbError(error);
  if (!data?.length) throw new ApiError(403, "Only platform administrators can change models", "forbidden");
  return json({ ok: true });
});
