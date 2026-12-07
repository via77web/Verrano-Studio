import Link from "next/link";
import { requireSession } from "@/lib/session";
import { StudioNav } from "@/components/studio/nav";
import { SignOut } from "@/components/studio/sign-out";
import { formatMicros } from "@/lib/money";
import { freeLocalMode } from "@/lib/free-mode";

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const { supabase, workspace, profile } = await requireSession();
  const { data: bal } = await supabase.from("workspace_balances").select("balance_micros").eq("workspace_id", workspace.id).maybeSingle();
  const free = freeLocalMode();
  return (
    <div className="h-full grid grid-cols-[220px_1fr] max-md:grid-cols-1">
      <aside className="max-md:hidden flex flex-col border-r border-ink-800 bg-ink-900/60 px-2 py-3">
        <Link href="/" className="px-2.5 pb-4 pt-1 block">
          <span className="text-[13px] font-semibold tracking-[0.32em] text-brass-500">VERRANO</span>
          <span className="block text-[11px] text-ink-500 mt-0.5 truncate">{workspace.name}</span>
        </Link>
        <StudioNav isAdmin={Boolean(profile.is_platform_admin)} free={free} />
        <div className="mt-auto px-2.5 pt-4 border-t border-ink-800 text-[12px] space-y-2">
          {free ? (
            <div className="text-ink-400" title="Paid and online services are switched off">Free · runs on this Mac</div>
          ) : (
            <Link href="/usage" className="flex justify-between text-ink-300 hover:text-ink-100">
              <span>Credits</span><span className="timecode text-ink-100">{formatMicros(bal?.balance_micros ?? 0)}</span>
            </Link>
          )}
          <div className="flex items-center justify-between text-ink-500">
            <span className="truncate">{profile.display_name}</span>
            <SignOut />
          </div>
        </div>
      </aside>
      <div className="min-w-0 h-full overflow-auto scroll-quiet">{children}</div>
    </div>
  );
}
