import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentWorkspace } from "@/lib/workspace";

/** For server components: signed-in user, workspace and profile, or redirect to sign-in. */
export async function requireSession() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const workspace = await currentWorkspace(supabase, user);
  const { data: profile } = await supabase.from("profiles").select("display_name, is_platform_admin").eq("id", user.id).maybeSingle();
  return { supabase, user, workspace, profile: profile ?? { display_name: user.email, is_platform_admin: false } };
}
