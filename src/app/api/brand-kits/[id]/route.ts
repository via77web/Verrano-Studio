import { z } from "zod";
import { ApiError, dbError, json, parseBody, route } from "@/lib/api";
import { BrandKitSchema, kitToRow } from "@/lib/brand-kits";

export const PUT = route<{ id: string }>(async (req, { supabase, params }) => {
  if (!z.uuid().safeParse(params.id).success) throw new ApiError(400, "Invalid id");
  const b = await parseBody(req, BrandKitSchema);
  const { data, error } = await supabase.from("brand_kits").update(kitToRow(b)).eq("id", params.id).select("id").maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, "Brand kit not found");
  return json({ ok: true });
});

export const DELETE = route<{ id: string }>(async (_req, { supabase, params }) => {
  if (!z.uuid().safeParse(params.id).success) throw new ApiError(400, "Invalid id");
  const { error } = await supabase.from("brand_kits").delete().eq("id", params.id);
  if (error) dbError(error);
  return json({ ok: true });
});
