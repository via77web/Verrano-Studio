import { dbError, json, parseBody, route } from "@/lib/api";
import { currentWorkspace } from "@/lib/workspace";
import { BrandKitSchema, kitToRow } from "@/lib/brand-kits";

export const GET = route(async (_req, { supabase, user }) => {
  const ws = await currentWorkspace(supabase, user);
  const { data, error } = await supabase.from("brand_kits").select("*").eq("workspace_id", ws.id).order("created_at");
  if (error) dbError(error);
  return json({ brandKits: data });
});

export const POST = route(async (req, { supabase, user }) => {
  const b = await parseBody(req, BrandKitSchema);
  const ws = await currentWorkspace(supabase, user);
  const { data, error } = await supabase.from("brand_kits").insert({ workspace_id: ws.id, ...kitToRow(b) }).select("id").single();
  if (error) dbError(error);
  return json({ id: data.id }, { status: 201 });
});
