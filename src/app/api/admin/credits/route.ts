import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, dbError, json, parseBody, route } from "@/lib/api";
import { usdToMicros } from "@/lib/money";

const Body = z.object({ workspaceId: z.uuid(), amountUsd: z.number().min(-10_000).max(10_000), note: z.string().min(3).max(300), requestKey: z.string().default(() => randomUUID()) });

export const POST = route(async (req, { supabase }) => {
  const b = await parseBody(req, Body);
  if (b.amountUsd === 0) throw new ApiError(400, "Amount must not be zero");
  const { error } = await supabase.rpc("admin_adjust_credits", { p_workspace: b.workspaceId, p_amount_micros: usdToMicros(b.amountUsd), p_note: b.note, p_idempotency_key: `admin:${b.requestKey}` });
  if (error) dbError(error);
  return json({ ok: true });
}, { limit: 20 });
