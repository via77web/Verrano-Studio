import { z } from "zod";
import { ApiError, dbError, json, parseBody, route } from "@/lib/api";
import { currentWorkspace } from "@/lib/workspace";
import { sniffMime, UPLOAD_RULES } from "@/lib/security/sniff";
import { createAdminClient } from "@/lib/supabase/admin";
import { MEDIA_BUCKET } from "@/lib/env";

const Body = z.object({
  path: z.string().regex(/^[0-9a-f-]{36}\/uploads\/[0-9a-f-]{36}\.[a-z0-9]{2,4}$/),
  kind: z.enum(["image", "logo", "video", "audio"]),
  originalFilename: z.string().max(200),
  projectId: z.uuid().nullable().default(null),
  referenceRole: z.enum(["before", "after", "material", "colour", "texture", "logo", "character", "product", "environment", "other"]).nullable().default(null),
  audioCategory: z.enum(["voiceover", "music", "sfx", "ambient"]).nullable().default(null),
  license: z.string().max(300).default("User-supplied; user confirmed rights"),
  voiceConsentReference: z.string().max(300).nullable().default(null),
});

/** Step 2: verify what was uploaded (magic bytes, size) and register it. */
export const POST = route(async (req, { supabase, user }) => {
  const b = await parseBody(req, Body);
  const ws = await currentWorkspace(supabase, user);
  if (!b.path.startsWith(`${ws.id}/`)) throw new ApiError(403, "Upload path does not belong to your workspace");
  const admin = createAdminClient();
  const folder = b.path.slice(0, b.path.lastIndexOf("/"));
  const name = b.path.slice(b.path.lastIndexOf("/") + 1);
  const { data: listing, error: lErr } = await admin.storage.from(MEDIA_BUCKET).list(folder, { search: name, limit: 1 });
  if (lErr) dbError(lErr);
  const obj = listing?.find((o) => o.name === name);
  if (!obj) throw new ApiError(404, "Upload not found. Please upload again.");
  const size = Number((obj.metadata as { size?: number } | null)?.size ?? 0);
  const rules = UPLOAD_RULES[b.kind];

  const { data: signed } = await admin.storage.from(MEDIA_BUCKET).createSignedUrl(b.path, 60);
  const head = signed ? await fetch(signed.signedUrl, { headers: { Range: "bytes=0-63" } }).then((r) => r.arrayBuffer()).catch(() => null) : null;
  const mime = head ? sniffMime(new Uint8Array(head)) : null;
  if (!mime || !rules.mimes.includes(mime) || size <= 0 || size > rules.maxBytes) {
    await admin.storage.from(MEDIA_BUCKET).remove([b.path]);
    throw new ApiError(415, `The file is not a valid ${b.kind} (${mime ?? "unknown type"}). It has been removed.`);
  }
  if (b.audioCategory === "voiceover" && /clone/i.test(b.license) && !b.voiceConsentReference) {
    throw new ApiError(400, "Cloned voices need a consent reference.");
  }
  const { data: asset, error } = await supabase.from("media_assets").insert({
    workspace_id: ws.id, project_id: b.projectId, kind: b.kind === "logo" ? "logo" : b.kind, origin: "upload",
    storage_path: b.path, mime_type: mime, size_bytes: size, original_filename: b.originalFilename,
    rights_confirmed: true, created_by: user.id,
  }).select("id").single();
  if (error) dbError(error);
  if (b.projectId && b.referenceRole) {
    const { error: rErr } = await supabase.from("reference_images").insert({ project_id: b.projectId, asset_id: asset.id, role: b.referenceRole });
    if (rErr) dbError(rErr);
  }
  if (b.kind === "audio") {
    await admin.from("audio_assets").insert({ asset_id: asset.id, workspace_id: ws.id, category: b.audioCategory ?? "music", license: b.license, consent_reference: b.voiceConsentReference });
  }
  await admin.from("audit_logs").insert({ workspace_id: ws.id, actor_id: user.id, action: "media.uploaded", target_type: "media_asset", target_id: asset.id, metadata: { kind: b.kind, size, rights_confirmed: true } });
  return json({ id: asset.id, mime, size }, { status: 201 });
}, { limit: 60 });
