import { NextResponse } from "next/server";
import { fetchFalJwks, verifyFalSignature } from "@/lib/security/fal-webhook";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * fal.ai completion webhook. Verified with ED25519 before anything else. It only nudges the worker to poll now;
 * the worker reads the authoritative result from the queue API, so a forged or replayed call cannot inject output.
 */
export async function POST(req: Request) {
  const raw = new Uint8Array(await req.arrayBuffer());
  if (raw.byteLength > 2_000_000) return NextResponse.json({ error: "too large" }, { status: 413 });
  const headers = {
    requestId: req.headers.get("x-fal-webhook-request-id"),
    userId: req.headers.get("x-fal-webhook-user-id"),
    timestamp: req.headers.get("x-fal-webhook-timestamp"),
    signature: req.headers.get("x-fal-webhook-signature"),
  };
  let keys;
  try {
    keys = await fetchFalJwks();
  } catch {
    return NextResponse.json({ error: "jwks unavailable" }, { status: 503 }); // fal retries
  }
  if (!verifyFalSignature(raw, headers, keys)) return NextResponse.json({ error: "invalid signature" }, { status: 401 });

  let body: { request_id?: string; status?: string };
  try { body = JSON.parse(new TextDecoder().decode(raw)); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); }
  const requestId = body.request_id ?? headers.requestId!;
  const db = createAdminClient();
  await db.from("webhook_events").upsert({ provider_id: "fal", request_id: requestId, payload_status: body.status ?? null }, { onConflict: "provider_id,request_id", ignoreDuplicates: true });
  await db.from("generation_jobs").update({ next_poll_at: new Date().toISOString() })
    .eq("provider_id", "fal").eq("provider_request_id", requestId).in("status", ["generating", "processing", "preparing"]);
  return NextResponse.json({ ok: true });
}
