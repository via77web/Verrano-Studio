import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, dbError, json, parseBody, route } from "@/lib/api";
import { currentWorkspace } from "@/lib/workspace";
import { UPLOAD_RULES } from "@/lib/security/sniff";
import { MEDIA_BUCKET } from "@/lib/env";

const Body = z.object({
  kind: z.enum(["image", "logo", "video", "audio"]),
  filename: z.string().min(1).max(200),
  sizeBytes: z.number().int().min(1),
  mimeType: z.string().max(100),
  rightsConfirmed: z.literal(true, { error: "Please confirm you have the rights to use this file" }),
});

const EXT: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov",
  "video/webm": "webm", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/mp4": "m4a", "audio/aac": "m4a",
};

/** Step 1: get a signed upload URL. The browser uploads straight to storage (no size limits on our server). */
export const POST = route(async (req, { supabase, user }) => {
  const b = await parseBody(req, Body);
  const rules = UPLOAD_RULES[b.kind];
  if (b.sizeBytes > rules.maxBytes) throw new ApiError(413, `File too large. Maximum for ${b.kind} is ${Math.round(rules.maxBytes / 1024 / 1024)} MB.`);
  const ext = EXT[b.mimeType];
  if (!ext) throw new ApiError(415, "Unsupported file type");
  const ws = await currentWorkspace(supabase, user);
  const path = `${ws.id}/uploads/${randomUUID()}.${ext}`;
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data) dbError({ message: error?.message ?? "Could not create upload URL" });
  return json({ path, token: data.token, signedUrl: data.signedUrl });
}, { limit: 60 });
