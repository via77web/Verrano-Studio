/**
 * Hosted (Cloudflare) setup: ask the render service to start the worker container now,
 * instead of waiting for the next one-minute check. Never throws; a missed wake only adds a minute.
 */
export async function wakeWorker(): Promise<void> {
  const url = process.env.RENDER_WAKE_URL;
  const secret = process.env.WAKE_SECRET;
  if (!url || !secret) return;
  try {
    await fetch(url, { method: "POST", headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(5000) });
  } catch { /* cron fallback */ }
}
