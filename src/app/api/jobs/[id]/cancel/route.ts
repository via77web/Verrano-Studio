import { z } from "zod";
import { ApiError, dbError, json, route } from "@/lib/api";

export const POST = route<{ id: string }>(async (_req, { supabase, params }) => {
  if (!z.uuid().safeParse(params.id).success) throw new ApiError(400, "Invalid job id");
  const { error } = await supabase.rpc("request_generation_cancel", { p_job: params.id });
  if (error) dbError(error);
  return json({ ok: true });
});
