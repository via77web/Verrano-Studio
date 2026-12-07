import { z } from "zod";
import { ApiError, dbError, json, parseBody, route } from "@/lib/api";

const Body = z.object({ review: z.enum(["pending", "approved", "rejected"]), select: z.boolean().default(false) });

export const PATCH = route<{ id: string }>(async (req, { supabase, params }) => {
  if (!z.uuid().safeParse(params.id).success) throw new ApiError(400, "Invalid id");
  const b = await parseBody(req, Body);
  const { data: v, error } = await supabase.from("scene_variations").update({ review: b.review }).eq("id", params.id).select("id, scene_id, asset_id").maybeSingle();
  if (error) dbError(error);
  if (!v) throw new ApiError(404, "Variation not found");
  if (b.select || b.review === "approved") {
    if (!v.asset_id) throw new ApiError(400, "This variation has no footage yet");
    const { error: e2 } = await supabase.from("scenes").update({ selected_variation_id: v.id }).eq("id", v.scene_id);
    if (e2) dbError(e2);
  }
  return json({ ok: true });
});
