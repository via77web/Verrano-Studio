import { z } from "zod";
import { ApiError, dbError, json, route } from "@/lib/api";
import { MEDIA_BUCKET } from "@/lib/env";

/** Short-lived signed URL for preview or download. RLS decides whether the user may see the asset. */
export const GET = route<{ id: string }>(async (req, { supabase, params }) => {
  if (!z.uuid().safeParse(params.id).success) throw new ApiError(400, "Invalid id");
  const { data, error } = await supabase.from("media_assets").select("storage_path, original_filename, mime_type").eq("id", params.id).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, "Not found");
  const download = new URL(req.url).searchParams.get("download") === "1";
  const { data: signed, error: sErr } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(data.storage_path, 60 * 30, download ? { download: data.original_filename ?? true } : undefined);
  if (sErr || !signed) dbError({ message: sErr?.message ?? "Could not sign URL" });
  return json({ url: signed.signedUrl, mime: data.mime_type });
}, { limit: 600 });

export const DELETE = route<{ id: string }>(async (_req, { supabase, params }) => {
  if (!z.uuid().safeParse(params.id).success) throw new ApiError(400, "Invalid id");
  const { data, error } = await supabase.from("media_assets").delete().eq("id", params.id).select("storage_path").maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, "Not found");
  await supabase.storage.from(MEDIA_BUCKET).remove([data.storage_path]);
  return json({ ok: true });
});
