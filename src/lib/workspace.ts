import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { ApiError, dbError } from "@/lib/api";

/** The user's current workspace (first membership; owners first). */
export async function currentWorkspace(supabase: SupabaseClient, user: User): Promise<{ id: string; name: string; role: string }> {
  const { data, error } = await supabase
    .from("workspace_members").select("role, workspaces!inner(id, name)")
    .eq("user_id", user.id).order("created_at", { ascending: true });
  if (error) dbError(error);
  const rows = (data ?? []) as unknown as { role: string; workspaces: { id: string; name: string } }[];
  const pick = rows.find((r) => r.role === "owner") ?? rows[0];
  if (!pick) throw new ApiError(403, "You are not a member of any workspace", "no_workspace");
  return { id: pick.workspaces.id, name: pick.workspaces.name, role: pick.role };
}
