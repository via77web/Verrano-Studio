"use client";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/browser";

export function SignOut() {
  const router = useRouter();
  return (
    <button aria-label="Sign out" title="Sign out" className="p-1 rounded-sm hover:bg-ink-800 hover:text-ink-200"
      onClick={async () => { await createClient().auth.signOut(); router.replace("/login"); router.refresh(); }}>
      <LogOut className="size-3.5" />
    </button>
  );
}
