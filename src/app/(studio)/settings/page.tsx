import { LtxProvider } from "@/lib/providers/ltx";
import { execFileSync } from "node:child_process";
import { requireSession } from "@/lib/session";
import { devProviderAllowed } from "@/lib/providers/dev";
import { freeLocalMode } from "@/lib/free-mode";
import { Badge, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { SettingsForm } from "./settings-form";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { supabase, user, workspace, profile } = await requireSession();
  const { data: ws } = await supabase.from("workspaces").select("name").eq("id", workspace.id).maybeSingle();
  const { data: members } = await supabase.from("workspace_members").select("user_id, role").eq("workspace_id", workspace.id);
  const devProvider = devProviderAllowed();
  let ffmpegOk = false;
  let textOk = false;
  const hosted = process.env.VERRANO_HOSTED === "true";
  if (!hosted) try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore", timeout: 5000 }); ffmpegOk = true;
    textOk = /\bdrawtext\b/.test(execFileSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8", timeout: 5000 }));
  } catch { /* not installed */ }
  const checks: [string, boolean, string][] = hosted ? [
    ["Video rendering (Cloudflare container)", Boolean(process.env.RENDER_WAKE_URL), "Set RENDER_WAKE_URL and WAKE_SECRET"],
    ["Cloudflare AI video", Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_AI_TOKEN), "Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AI_TOKEN"],
    ["fal.ai video generation (optional)", Boolean(process.env.FAL_KEY), "Optional: set FAL_KEY"],
    ["AI Director (Claude, optional)", Boolean(process.env.ANTHROPIC_API_KEY), "Optional: set ANTHROPIC_API_KEY"],
  ] : [
    ["FFmpeg (needed to make and export videos)", ffmpegOk, "Install it: brew install ffmpeg-full, then restart VERRANO"],
    ["FFmpeg text support (on-screen text and captions)", textOk, "Install the full build: brew install ffmpeg-full, then restart VERRANO"],
    ...(freeLocalMode() ? [["Free local version: paid and online services are switched off", true, ""] as [string, boolean, string]] : [
      ["fal.ai video generation", Boolean(process.env.FAL_KEY), "Set FAL_KEY in .env.local"] as [string, boolean, string],
      ["AI Director (Claude)", Boolean(process.env.ANTHROPIC_API_KEY), "Set ANTHROPIC_API_KEY in .env.local"] as [string, boolean, string],
    ]),
    ["AI video on this Mac (LTX, free)", new LtxProvider().isConfigured(), "Optional: install ltx-2-mlx and set VERRANO_LTX_DIR in .env.local"],
    ...(freeLocalMode() ? [] : [["Provider webhooks", Boolean(process.env.PUBLIC_WEBHOOK_BASE_URL), "Optional: the worker polls fal.ai when no public URL is set"] as [string, boolean, string]]),
    ["Test pattern provider (not AI)", devProvider, "Development only: ENABLE_DEV_TEST_PROVIDER=true"],
  ];
  return (
    <div className="px-8 py-7 max-w-4xl">
      <PageHeader title="Settings" description={`Signed in as ${user.email}.`} />
      <SectionTitle>Profile and workspace</SectionTitle>
      <div className="mb-10"><SettingsForm displayName={profile.display_name ?? ""} workspaceName={ws?.name ?? ""} /></div>

      <SectionTitle>Members</SectionTitle>
      <ul className="mb-10 text-[13px]">
        {(members ?? []).map((m) => (
          <li key={m.user_id} className="flex items-center gap-3 border-b border-ink-850 py-1.5">
            <span className="timecode text-ink-400">{m.user_id === user.id ? "You" : m.user_id.slice(0, 8)}</span><Badge>{m.role}</Badge>
          </li>
        ))}
      </ul>
      <p className="-mt-8 mb-10 text-[12px] text-ink-500">Invitations arrive with team workspaces in Phase 3.</p>

      <SectionTitle>Services on this machine</SectionTitle>
      <ul className="text-[13px]">
        {checks.map(([name, ok, hint]) => (
          <li key={name} className="flex items-center gap-3 border-b border-ink-850 py-2">
            <Badge tone={ok ? "ok" : "neutral"}>{ok ? "Ready" : "Off"}</Badge><span>{name}</span>
            {!ok && <span className="ml-auto text-ink-500 text-[12px]">{hint}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
