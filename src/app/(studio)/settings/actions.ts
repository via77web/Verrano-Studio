"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/session";

export type SettingsState = { ok?: string; error?: string };

const Schema = z.object({ displayName: z.string().trim().min(1).max(80), workspaceName: z.string().trim().min(1).max(120) });

export async function saveSettings(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const parsed = Schema.safeParse({ displayName: form.get("displayName"), workspaceName: form.get("workspaceName") });
  if (!parsed.success) return { error: "Names must be between 1 and 80 (profile) or 120 (workspace) characters." };
  const { supabase, user, workspace } = await requireSession();
  const { error: pErr } = await supabase.from("profiles").update({ display_name: parsed.data.displayName }).eq("id", user.id);
  if (pErr) return { error: "Could not save your profile." };
  // RLS allows this only for workspace owners and admins; editors get zero rows back.
  const { data, error: wErr } = await supabase.from("workspaces").update({ name: parsed.data.workspaceName }).eq("id", workspace.id).select("id");
  if (wErr) return { error: "Could not save the workspace name." };
  revalidatePath("/", "layout");
  return { ok: data?.length ? "Saved." : "Profile saved. Only workspace owners and admins can rename the workspace." };
}
