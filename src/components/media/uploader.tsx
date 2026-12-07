"use client";
import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { api, ClientApiError } from "@/lib/client-api";
import { createClient } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/primitives";

export type UploadKind = "image" | "logo" | "video" | "audio";
/** "media" lets the person pick a photo or a clip; the real kind comes from the file. */
type PickKind = UploadKind | "media";
const ACCEPT: Record<PickKind, string> = {
  image: "image/png,image/jpeg,image/webp", logo: "image/png,image/jpeg,image/webp",
  video: "video/mp4,video/quicktime,video/webm", audio: "audio/mpeg,audio/wav,audio/mp4,audio/aac,audio/x-wav",
  media: "image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm",
};

export interface UploadOptions {
  kind: UploadKind;
  projectId?: string | null;
  referenceRole?: string | null;
  audioCategory?: "voiceover" | "music" | "sfx" | "ambient" | null;
}

/** Signed direct-to-storage upload with server-side verification. Requires a rights confirmation. */
export async function uploadFile(file: File, o: UploadOptions): Promise<string> {
  const init = await api<{ path: string; token: string }>("/api/uploads", {
    method: "POST", json: { kind: o.kind, filename: file.name, sizeBytes: file.size, mimeType: file.type, rightsConfirmed: true },
  });
  const { error } = await createClient().storage.from("media").uploadToSignedUrl(init.path, init.token, file, { contentType: file.type });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  const done = await api<{ id: string }>("/api/uploads/complete", {
    method: "POST",
    json: { path: init.path, kind: o.kind, originalFilename: file.name, projectId: o.projectId ?? null, referenceRole: o.referenceRole ?? null, audioCategory: o.audioCategory ?? null },
  });
  return done.id;
}

export function UploadButton({ label = "Upload", onUploaded, kind, ...rest }: Omit<UploadOptions, "kind"> & { kind: PickKind; label?: string; onUploaded: (id: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  return (
    <div className="inline-flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" loading={busy} onClick={() => {
          if (!confirmed && !window.confirm("Confirm you own or have permission to use this file (including any people, voices, logos or music in it).")) return;
          setConfirmed(true); input.current?.click();
        }}><Upload className="size-3.5" />{label}</Button>
      </div>
      <input ref={input} type="file" accept={ACCEPT[kind]} className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        setBusy(true); setErr(null);
        const real: UploadKind = kind === "media" ? (f.type.startsWith("video/") ? "video" : "image") : kind;
        try { onUploaded(await uploadFile(f, { ...rest, kind: real })); }
        catch (x) { setErr(x instanceof ClientApiError ? x.message : (x as Error).message); }
        finally { setBusy(false); }
      }} />
      {err && <span role="alert" className="text-[12px] text-err">{err}</span>}
    </div>
  );
}
