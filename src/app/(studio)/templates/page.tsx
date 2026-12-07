import Link from "next/link";
import { TEMPLATES } from "@/lib/director/templates";
import { Badge, Button, PageHeader } from "@/components/ui/primitives";
import { CAMERA_LABELS } from "@/lib/domain/cinematic";

export const metadata = { title: "Templates" };

export default function TemplatesPage() {
  return (
    <div className="px-8 py-7 max-w-6xl">
      <PageHeader title="Templates" description="Editable scene structures with timing, camera direction, transitions and branding slots." />
      <div className="grid grid-cols-2 max-lg:grid-cols-1 gap-3">
        {TEMPLATES.map((t) => (
          <article key={t.slug} className="border border-ink-800 rounded-md bg-ink-900 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] text-ink-500">{t.category}</div>
                <h2 className="text-[15px] font-medium">{t.name}</h2>
                <p className="text-[13px] text-ink-400">{t.description}</p>
              </div>
              <Link href={`/create?template=${t.slug}`}><Button size="sm" variant="primary">Use</Button></Link>
            </div>
            <div className="mt-2 flex gap-1"><Badge>{t.durationS}s</Badge><Badge>{t.aspectRatio}</Badge><Badge>{t.style.replace(/_/g, " ")}</Badge></div>
            <ol className="mt-3 space-y-1 text-[12px]">
              {t.scenes.map((s, i) => (
                <li key={i} className="grid grid-cols-[20px_1fr_auto] gap-2 text-ink-300">
                  <span className="timecode text-ink-500">{i + 1}</span><span className="truncate">{s.title} — <span className="text-ink-500">{s.purpose}</span></span>
                  <span className="text-ink-500">{CAMERA_LABELS[s.camera]}</span>
                </li>
              ))}
            </ol>
            <p className="mt-2 text-[12px] text-ink-500">Music: {t.music}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
