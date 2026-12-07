"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DndContext, PointerSensor, KeyboardSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Film, Plus, RefreshCw, Wand2 } from "lucide-react";
import { api, ClientApiError } from "@/lib/client-api";
import { formatMicros } from "@/lib/money";
import { Badge, Button, Notice, Select } from "@/components/ui/primitives";
import { SceneCard } from "./scene-card";
import { SceneInspector } from "./scene-inspector";
import { GenerateDialog } from "./generate-dialog";
import { PlanPanel } from "./plan-panel";
import { ACTIVE, type StatusDTO } from "./types";

export interface ModelOption { id: string; name: string; mode: string; durations: number[]; devOnly: boolean; lastFrame: boolean }

export function StoryboardStudio({ projectId, models, directorAvailable, enhanceModes, templates, initialError, free = false }: {
  projectId: string; models: ModelOption[]; directorAvailable: boolean; free?: boolean; enhanceModes: { id: string; label: string }[];
  templates: { slug: string; name: string }[]; initialError: string | null;
}) {
  const [data, setData] = useState<StatusDTO | null>(null);
  const [error, setError] = useState<string | null>(initialError);
  const [selected, setSelected] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [generateFor, setGenerateFor] = useState<string[] | null>(null);
  const [regenSource, setRegenSource] = useState<string>(directorAvailable ? "ai_director" : templates[0]?.slug ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sourceTouched = useRef(false);
  const load = useCallback(async () => {
    try {
      const d = await api<StatusDTO>(`/api/projects/${projectId}/status`);
      setData(d);
      // Start the re-direct picker on the template this storyboard was built from.
      const slug = d.project.plan?.template_slug;
      if (!sourceTouched.current && slug && templates.some((t) => t.slug === slug)) setRegenSource(slug);
      return d;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, [projectId, templates]);

  // Poll: fast while jobs run, slow otherwise. refresh() reloads now and re-arms the same loop,
  // so status keeps updating after the user approves a generation.
  const tickRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    let live = true;
    let latest = 0;
    const tick = async () => {
      if (timer.current) clearTimeout(timer.current);
      const mine = ++latest;
      const d = await load();
      if (!live || mine !== latest) return; // a newer tick owns the loop

      const running = d?.jobs.some((j) => ACTIVE.has(j.status));
      timer.current = setTimeout(tick, running ? 4000 : 20000);
    };
    tickRef.current = tick;
    void tick();
    return () => { live = false; if (timer.current) clearTimeout(timer.current); };
  }, [load]);

  const refresh = useCallback(() => tickRef.current(), []);

  const scenes = useMemo(() => data?.scenes ?? [], [data]);
  const totalMs = scenes.reduce((a, s) => a + s.duration_ms, 0);
  const latestJob = useMemo(() => {
    const m = new Map<string, StatusDTO["jobs"][number]>();
    for (const j of data?.jobs ?? []) if (!m.has(j.scene_id)) m.set(j.scene_id, j);
    return m;
  }, [data]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  async function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id || !data) return;
    const ids = scenes.map((s) => s.id);
    const next = arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)));
    setData({ ...data, scenes: next.map((id, i) => ({ ...scenes.find((s) => s.id === id)!, position: i })) });
    try { await api(`/api/projects/${projectId}/scenes`, { method: "PUT", json: { orderedIds: next } }); }
    catch (x) { setError((x as Error).message); }
    void refresh();
  }

  async function action(label: string, fn: () => Promise<unknown>) {
    setBusy(label); setError(null);
    try { await fn(); await refresh(); }
    catch (x) { setError(x instanceof ClientApiError ? x.message : (x as Error).message); }
    finally { setBusy(null); }
  }

  async function regenerateStoryboard() {
    if (scenes.length && !window.confirm("Replace the storyboard? The current one is saved as a version. Generated clips stay in the media library.")) return;
    const isAi = regenSource === "ai_director";
    await action("regen", () => api(`/api/projects/${projectId}/director`, {
      method: "POST", json: { source: isAi ? "ai_director" : "template", templateSlug: isAi ? undefined : regenSource, subject: data?.project.name ?? "", replaceExisting: true },
    }));
  }

  if (!data) {
    return <div className="p-8 text-[13px] text-ink-400">{error ? <Notice tone="err">{error}</Notice> : "Loading storyboard…"}</div>;
  }
  const { project } = data;
  const selectedScene = scenes.find((s) => s.id === selected) ?? null;
  const overTarget = totalMs > project.target_duration_s * 1000;
  const running = data.jobs.filter((j) => ACTIVE.has(j.status)).length;

  return (
    <div className="h-full grid grid-rows-[auto_1fr]">
      <header className="flex items-center gap-3 px-5 h-12 border-b border-ink-800 bg-ink-900/60">
        <Link href="/projects" className="text-[12px] text-ink-400 hover:text-ink-100">Projects</Link>
        <span className="text-ink-600">/</span>
        <h1 className="text-[14px] font-medium truncate">{project.name}</h1>
        <Badge>{project.aspect_ratio}</Badge>
        <Badge tone={overTarget ? "warn" : "neutral"} title="Storyboard length / target">
          <span className="timecode">{(totalMs / 1000).toFixed(1)}s / {project.target_duration_s}s</span>
        </Badge>
        {project.plan && <Badge tone={project.plan.source === "ai_director" ? "brass" : "neutral"}>{project.plan.source === "ai_director" ? "AI Director" : "Template"}</Badge>}
        {running > 0 && <Badge tone="info"><span className="size-1.5 rounded-full bg-info pulse-dot" />{running} generating</Badge>}
        <div className="ml-auto flex items-center gap-2">
          {!free && <span className="text-[12px] text-ink-400 hidden lg:inline">Spent on project <span className="timecode text-ink-200">{formatMicros(data.projectCommittedMicros)}</span>{project.spend_limit_micros !== null && <> of <span className="timecode">{formatMicros(project.spend_limit_micros)}</span></>}</span>}
          <Select value={regenSource} onChange={(e) => { sourceTouched.current = true; setRegenSource(e.target.value); }} className="w-44 h-7 text-xs" aria-label="Storyboard source">
            {directorAvailable && <option value="ai_director">AI Director</option>}
            {templates.map((t) => <option key={t.slug} value={t.slug}>Template: {t.name}</option>)}
          </Select>
          <Button size="sm" onClick={regenerateStoryboard} loading={busy === "regen"}><RefreshCw className="size-3.5" />{scenes.length ? "Re-direct" : "Create storyboard"}</Button>
          <Button size="sm" variant="primary" disabled={!scenes.length} onClick={() => setGenerateFor(checked.size ? [...checked] : scenes.filter((s) => !s.selected_variation_id).map((s) => s.id))}>
            <Wand2 className="size-3.5" />{checked.size ? `Generate ${checked.size} selected` : "Generate missing"}
          </Button>
          <Link href={`/projects/${projectId}/editor`}><Button size="sm"><Film className="size-3.5" />Editor</Button></Link>
        </div>
      </header>

      <div className="min-h-0 grid grid-cols-[1fr_400px] max-xl:grid-cols-[1fr_340px]">
        <main className="min-h-0 overflow-auto scroll-quiet p-5 space-y-5">
          {error && <Notice tone="err">{error}</Notice>}
          {overTarget && <Notice tone="warn">The storyboard is longer than the {project.target_duration_s}-second target. The timeline is capped at 60 seconds.</Notice>}
          <PlanPanel project={project} onSaved={refresh} projectId={projectId} />

          <section aria-label="Scenes">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-300">Scenes · drag to reorder</h2>
              <div className="flex gap-2">
                {checked.size > 0 && <Button size="sm" variant="ghost" onClick={() => setChecked(new Set())}>Clear selection</Button>}
                <Button size="sm" disabled={totalMs >= 60_000 || scenes.length >= 24} loading={busy === "add"}
                  onClick={() => action("add", () => api(`/api/projects/${projectId}/scenes`, { method: "POST", json: { durationMs: Math.min(4000, 60_000 - totalMs) } }))}>
                  <Plus className="size-3.5" />Add scene
                </Button>
              </div>
            </div>
            {!scenes.length ? (
              <div className="border border-dashed border-ink-700 rounded-md p-10 text-center text-[13px] text-ink-400">No scenes yet. Create a storyboard with the AI Director or a template above.</div>
            ) : (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                <SortableContext items={scenes.map((s) => s.id)} strategy={rectSortingStrategy}>
                  <ol className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
                    {scenes.map((s, i) => (
                      <SceneCard key={s.id} scene={s} index={i} job={latestJob.get(s.id) ?? null} selected={selected === s.id}
                        checked={checked.has(s.id)} aspect={project.aspect_ratio}
                        onSelect={() => setSelected(s.id)}
                        onCheck={(v) => setChecked((prev) => { const n = new Set(prev); if (v) n.add(s.id); else n.delete(s.id); return n; })} />
                    ))}
                  </ol>
                </SortableContext>
              </DndContext>
            )}
          </section>
        </main>
        <aside className="min-h-0 overflow-auto scroll-quiet border-l border-ink-800 bg-ink-900/40">
          {selectedScene ? (
            <SceneInspector key={selectedScene.id} scene={selectedScene} project={project} models={models} jobs={data.jobs.filter((j) => j.scene_id === selectedScene.id)}
              enhanceModes={enhanceModes} directorAvailable={directorAvailable} free={free} totalMs={totalMs}
              onChanged={refresh} onGenerate={() => setGenerateFor([selectedScene.id])} onDeleted={() => { setSelected(null); void refresh(); }} />
          ) : (
            <div className="p-6 text-[13px] text-ink-400">Select a scene to edit its prompt, camera, lighting, references and model, or to review generated clips.</div>
          )}
        </aside>
      </div>

      {generateFor && (
        <GenerateDialog projectId={projectId} sceneIds={generateFor} onClose={() => setGenerateFor(null)}
          onQueued={() => { setGenerateFor(null); setChecked(new Set()); void refresh(); }} />
      )}
    </div>
  );
}
