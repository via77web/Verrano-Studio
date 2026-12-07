"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client-api";

const cache = new Map<string, { url: string; at: number }>();
const pending = new Map<string, Promise<string>>();
const TTL = 20 * 60 * 1000; // URLs are signed for 30 minutes

export function fetchAssetUrl(id: string): Promise<string> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.url);
  if (pending.has(id)) return pending.get(id)!;
  const p = api<{ url: string }>(`/api/assets/${id}`).then((r) => {
    cache.set(id, { url: r.url, at: Date.now() });
    pending.delete(id);
    return r.url;
  }).catch((e) => { pending.delete(id); throw e; });
  pending.set(id, p);
  return p;
}

/** Signed URL for a media asset (cached, refreshed before expiry). */
export function useAssetUrl(id: string | null | undefined): string | null {
  const [state, setState] = useState<{ id: string; url: string | null } | null>(() => (id ? { id, url: cache.get(id)?.url ?? null } : null));
  useEffect(() => {
    if (!id) return;
    let live = true;
    fetchAssetUrl(id).then((u) => { if (live) setState({ id, url: u }); }).catch(() => { if (live) setState({ id, url: null }); });
    return () => { live = false; };
  }, [id]);
  if (!id) return null;
  return state?.id === id ? state.url : cache.get(id)?.url ?? null;
}
