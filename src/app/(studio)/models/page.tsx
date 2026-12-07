import { requireSession } from "@/lib/session";
import { allModelCapabilities, availableModelCapabilities } from "@/lib/providers/registry";
import { Badge, PageHeader } from "@/components/ui/primitives";
import { formatMicros } from "@/lib/money";
import { directorConfigured, DIRECTOR_MODEL } from "@/lib/director/director";

export const metadata = { title: "AI models" };

export default async function ModelsPage() {
  const { supabase } = await requireSession();
  const { data: rows } = await supabase.from("ai_models").select("id, enabled, pricing, pricing_source, pricing_verified_at");
  const available = new Set(availableModelCapabilities().map((m) => m.modelId));
  return (
    <div className="px-8 py-7 max-w-6xl">
      <PageHeader title="AI models" description="Every integration is verified against official documentation. Prices are stored in the database and editable by administrators." />
      <table className="w-full text-[13px]">
        <thead className="text-left text-[11px] uppercase tracking-[0.06em] text-ink-400 border-b border-ink-800">
          <tr><th className="py-2 font-medium">Model</th><th className="font-medium">Mode</th><th className="font-medium">Durations</th><th className="font-medium">Native output</th><th className="font-medium">Controls</th><th className="font-medium">Price / second</th><th className="font-medium">Status</th></tr>
        </thead>
        <tbody>
          {allModelCapabilities().map((m) => {
            const row = rows?.find((r) => r.id === m.modelId);
            const tiers = (row?.pricing as { per_second?: Record<string, { silent: number; audio?: number }> } | undefined)?.per_second ?? {};
            return (
              <tr key={m.modelId} className="border-b border-ink-850 align-top">
                <td className="py-2.5 pr-3"><div className="font-medium">{m.displayName}</div><div className="text-[11px] text-ink-500 timecode">{m.modelId}</div></td>
                <td className="py-2.5">{m.mode === "text_to_video" ? "Text → video" : "Image → video"}</td>
                <td className="py-2.5 timecode">{m.durations.join(", ")}s</td>
                <td className="py-2.5"><div className="timecode">{m.resolutions.join(", ")}</div><div className="text-[11px] text-ink-500">{m.aspectRatios.join(" ")}</div></td>
                <td className="py-2.5"><div className="flex flex-wrap gap-1">{m.firstFrame && <Badge>first frame</Badge>}{m.lastFrame && <Badge>last frame</Badge>}{m.nativeAudio && <Badge>audio</Badge>}{m.seed && <Badge>seed</Badge>}{m.negativePrompt && <Badge>negative</Badge>}</div></td>
                <td className="py-2.5 timecode text-[12px]">
                  {Object.entries(tiers).map(([res, p]) => <div key={res}>{res}: {formatMicros(p.silent, { precise: true })}{p.audio !== undefined && <> · audio {formatMicros(p.audio, { precise: true })}</>}</div>)}
                  {row?.pricing_verified_at && <div className="text-[11px] text-ink-500">verified {row.pricing_verified_at}</div>}
                </td>
                <td className="py-2.5">
                  {m.devOnly ? <Badge tone="warn">Dev only · not AI</Badge> : available.has(m.modelId) && row?.enabled ? <Badge tone="ok">Ready</Badge> : !row?.enabled ? <Badge>Disabled</Badge> : <Badge tone="warn">Needs FAL_KEY</Badge>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="mt-6 text-[13px] text-ink-300 space-y-1">
        <p>AI Director: <span className="timecode">{DIRECTOR_MODEL}</span> {directorConfigured() ? <Badge tone="ok">Ready</Badge> : <Badge tone="warn">Needs ANTHROPIC_API_KEY</Badge>}</p>
        <p className="text-ink-500">More providers (Runway, Luma, Google Veo direct, OpenAI video, MiniMax, Seedance, Wan, Vidu) are planned for Phase 2 after their APIs and licences are verified. See AI_PROVIDER_INTEGRATIONS.md.</p>
      </div>
    </div>
  );
}
