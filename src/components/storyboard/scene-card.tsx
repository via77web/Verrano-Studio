"use client";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Image as ImageIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { Badge } from "@/components/ui/primitives";
import { useAssetUrl } from "@/components/media/use-asset-url";
import { CAMERA_LABELS, type CameraMovement } from "@/lib/domain/cinematic";
import { formatMicros } from "@/lib/money";
import type { JobDTO, SceneDTO } from "./types";

export function statusTone(status: string): "ok" | "err" | "info" | "neutral" | "warn" {
  if (status === "completed") return "ok";
  if (status === "failed") return "err";
  if (status === "cancelled") return "warn";
  if (["queued", "preparing", "generating", "processing"].includes(status)) return "info";
  return "neutral";
}

export function SceneCard({ scene, index, job, selected, checked, aspect, onSelect, onCheck }: {
  scene: SceneDTO; index: number; job: JobDTO | null; selected: boolean; checked: boolean; aspect: string;
  onSelect: () => void; onCheck: (v: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: scene.id });
  const chosen = scene.scene_variations.find((v) => v.id === scene.selected_variation_id);
  const url = useAssetUrl(chosen?.asset_id);
  const [w, h] = aspect.split(":").map(Number);
  const running = job && ["queued", "preparing", "generating", "processing"].includes(job.status);

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("group rounded-md border bg-ink-900 overflow-hidden transition-colors", selected ? "border-brass-500" : "border-ink-800 hover:border-ink-600", isDragging && "opacity-60 z-10")}>
      <div className="relative bg-ink-950" style={{ aspectRatio: `${w} / ${h}`, maxHeight: 220 }}>
        {url ? (
          <video src={url} muted playsInline loop preload="metadata" className="absolute inset-0 size-full object-cover"
            onMouseEnter={(e) => void e.currentTarget.play().catch(() => undefined)} onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }} />
        ) : (
          <div className="absolute inset-0 grid place-items-center text-ink-600"><ImageIcon className="size-6" strokeWidth={1.25} /></div>
        )}
        <div className="absolute top-1.5 left-1.5 flex items-center gap-1">
          <input type="checkbox" aria-label={`Select scene ${index + 1}`} checked={checked} onChange={(e) => onCheck(e.target.checked)} className="accent-[var(--color-brass-500)]" />
          <span className="timecode text-[11px] bg-ink-950/80 px-1 rounded-sm">{String(index + 1).padStart(2, "0")}</span>
        </div>
        <button {...attributes} {...listeners} aria-label={`Drag scene ${index + 1}`} className="absolute top-1 right-1 p-1 rounded-sm bg-ink-950/70 text-ink-300 opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-grab">
          <GripVertical className="size-3.5" />
        </button>
        <span className="absolute bottom-1.5 right-1.5 timecode text-[11px] bg-ink-950/80 px-1 rounded-sm">{(scene.duration_ms / 1000).toFixed(1)}s</span>
      </div>
      <button onClick={onSelect} className="block w-full text-left px-3 py-2.5">
        <div className="text-[13px] font-medium truncate">{scene.title || "Untitled scene"}</div>
        <div className="mt-0.5 text-[12px] text-ink-400 line-clamp-2 min-h-[2lh]">{scene.visual_description || scene.prompt || "No description"}</div>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {scene.camera.movement && <Badge>{CAMERA_LABELS[scene.camera.movement as CameraMovement] ?? scene.camera.movement}</Badge>}
          {scene.mode === "image_to_video" && <Badge tone="brass">My media</Badge>}
          {job && (
            <Badge tone={statusTone(job.status)} title={job.error_message ?? job.stage ?? undefined}>
              {running && <span className="size-1.5 rounded-full bg-current pulse-dot" />}
              {running ? job.stage ?? job.status : job.status}
            </Badge>
          )}
          {job?.status === "completed" && job.actual_cost_micros !== null && job.actual_cost_micros > 0 && <span className="timecode text-[11px] text-ink-500">{formatMicros(job.actual_cost_micros)}</span>}
          {scene.scene_variations.length > 1 && <span className="text-[11px] text-ink-500">{scene.scene_variations.length} takes</span>}
        </div>
      </button>
    </li>
  );
}
