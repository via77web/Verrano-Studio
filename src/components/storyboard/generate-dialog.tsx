"use client";
import { useEffect, useRef, useState } from "react";
import { api, ClientApiError } from "@/lib/client-api";
import { formatMicros, MICROS_PER_USD } from "@/lib/money";
import { Badge, Button, Notice } from "@/components/ui/primitives";

interface Estimate {
  totalMicros: number; projectCommittedMicros: number; spendLimitMicros: number | null; balanceMicros: number;
  perScene: { sceneId: string; title: string; model: string; devOnly: boolean; localOnly?: boolean; generatedSeconds: number; sceneSeconds: number; resolution: string; audio: boolean; reframed: boolean; reasons: string[]; micros: number; prompt: string }[];
}

/** Shows the exact estimate and asks for explicit approval before anything is queued. */
export function GenerateDialog({ projectId, sceneIds, onClose, onQueued }: { projectId: string; sceneIds: string[]; onClose: () => void; onQueued: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [est, setEst] = useState<Estimate | null>(null);
  const [fetchError, setError] = useState<string | null>(null);
  const error = sceneIds.length ? fetchError : "Every scene already has footage. Select scenes to regenerate them.";
  const [busy, setBusy] = useState(false);
  const [showPrompts, setShowPrompts] = useState(false);
  const [requestKey] = useState(() => crypto.randomUUID());

  useEffect(() => {
    ref.current?.showModal();
    if (!sceneIds.length) return;
    api<Estimate>(`/api/projects/${projectId}/estimate`, { method: "POST", json: { sceneIds } }).then(setEst).catch((e) => setError(e.message));
  }, [projectId, sceneIds]);

  const overLimit = est && est.spendLimitMicros !== null && est.projectCommittedMicros + est.totalMicros > est.spendLimitMicros;
  const overBalance = est && est.totalMicros > est.balanceMicros;
  const free = est !== null && est.totalMicros === 0;

  async function confirm() {
    if (!est) return;
    setBusy(true); setError(null);
    try {
      await api(`/api/projects/${projectId}/generate`, { method: "POST", json: { sceneIds, approvedMaxUsd: est.totalMicros / MICROS_PER_USD, requestKey } });
      onQueued();
    } catch (e) { setError(e instanceof ClientApiError ? e.message : (e as Error).message); setBusy(false); }
  }

  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(720px,92vw)] max-h-[85vh] rounded-md border border-ink-700 bg-ink-900 text-ink-100 p-0 backdrop:bg-black/60">
      <div className="px-5 py-4 border-b border-ink-800 flex items-center justify-between">
        <h2 className="text-[15px] font-medium">{free ? "Make clips" : "Approve generation"}</h2>
        <button className="text-ink-400 hover:text-ink-100 text-[13px]" onClick={() => ref.current?.close()}>Close</button>
      </div>
      <div className="px-5 py-4 space-y-4 overflow-auto max-h-[60vh] scroll-quiet">
        {!est && !error && <p className="text-[13px] text-ink-400">Calculating estimate…</p>}
        {est && (
          <>
            <table className="w-full text-[13px]">
              <thead className="text-[11px] uppercase tracking-[0.06em] text-ink-400 text-left">
                <tr><th className="pb-2 font-medium">Scene</th><th className="font-medium">Model</th><th className="font-medium">Generated</th><th className="font-medium text-right">Estimate</th></tr>
              </thead>
              <tbody>
                {est.perScene.map((s) => (
                  <tr key={s.sceneId} className="border-t border-ink-800 align-top">
                    <td className="py-2 pr-3"><div className="truncate max-w-48">{s.title}</div>
                      {showPrompts && <p className="mt-1 text-[12px] text-ink-400 whitespace-pre-wrap">{s.prompt}</p>}</td>
                    <td className="py-2 pr-3">
                      <div>{s.model}</div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {s.devOnly && <Badge tone="warn">test pattern</Badge>}{s.localOnly && <Badge tone="ok">your media</Badge>}<Badge>{s.resolution}</Badge>{s.audio && <Badge tone="brass">audio</Badge>}{s.reframed && <Badge tone="warn" title="Model cannot produce this aspect ratio natively; centre-cropped at render">reframed</Badge>}
                      </div>
                    </td>
                    <td className="py-2 timecode text-ink-300">{s.generatedSeconds}s{s.generatedSeconds > s.sceneSeconds && <span className="text-ink-500"> (uses {s.sceneSeconds}s)</span>}</td>
                    <td className="py-2 text-right timecode">{free ? "Free" : formatMicros(s.micros)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="border-t border-ink-700"><td colSpan={3} className="pt-2 font-medium">Total</td><td className="pt-2 text-right timecode font-medium text-brass-400">{free ? "Free" : formatMicros(est.totalMicros)}</td></tr></tfoot>
            </table>
            <button className="text-[12px] text-ink-400 hover:text-ink-100" onClick={() => setShowPrompts((v) => !v)}>{showPrompts ? "Hide" : "Show"} final prompts</button>
            {free ? <>
              <p className="text-[12px] text-ink-400">Made on this computer from your own media, free.</p>
              {est.perScene.some((s) => s.devOnly) && <Notice tone="warn">{est.perScene.filter((s) => s.devOnly).length} scene(s) have no photo or clip and will be coloured test patterns. Close this, open those scenes and press Upload.</Notice>}
            </> : <>
            <div className="grid grid-cols-3 gap-px bg-ink-800 border border-ink-800 rounded-sm text-[12px]">
              <div className="bg-ink-900 px-3 py-2"><div className="text-ink-400">Credits available</div><div className="timecode text-ink-100">{formatMicros(est.balanceMicros)}</div></div>
              <div className="bg-ink-900 px-3 py-2"><div className="text-ink-400">Project so far</div><div className="timecode text-ink-100">{formatMicros(est.projectCommittedMicros)}</div></div>
              <div className="bg-ink-900 px-3 py-2"><div className="text-ink-400">Project limit</div><div className="timecode text-ink-100">{est.spendLimitMicros === null ? "None" : formatMicros(est.spendLimitMicros)}</div></div>
            </div>
            <p className="text-[12px] text-ink-400">Credits are reserved now and charged only for clips that complete. Failed or cancelled clips are refunded automatically. Prices come from the model catalogue (verified dates on the AI Models page).</p>
            {overLimit && <Notice tone="warn">This exceeds the project spending limit. Raise it in the plan panel first.</Notice>}
            {overBalance && <Notice tone="warn">Not enough credits. Ask an administrator to add credits.</Notice>}
            </>}
          </>
        )}
        {error && <Notice tone="err">{error}</Notice>}
      </div>
      <div className="px-5 py-3 border-t border-ink-800 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => ref.current?.close()}>Cancel</Button>
        <Button variant="primary" disabled={!est || Boolean(overLimit) || Boolean(overBalance)} loading={busy} onClick={confirm}>
          {free ? "Make clips" : <>Approve {est ? formatMicros(est.totalMicros) : ""} and generate</>}
        </Button>
      </div>
    </dialog>
  );
}
