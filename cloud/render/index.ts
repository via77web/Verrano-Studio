import { DurableObject } from "cloudflare:workers";

/**
 * Wakes the VERRANO worker container only when there is work, so it costs nothing while idle.
 * A cron trigger checks Supabase every minute; the web app can also POST /wake.
 * The container exits on its own after WORKER_EXIT_WHEN_IDLE_S idle seconds.
 */
interface Env {
  RENDER: DurableObjectNamespace<RenderContainer>;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  WAKE_SECRET: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_AI_TOKEN?: string;
  FAL_KEY?: string;
  INSTANCE?: string;
}

const PASS_THROUGH = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_AI_TOKEN", "FAL_KEY"] as const;

export class RenderContainer extends DurableObject<Env> {
  private current: Promise<void> | undefined;

  wake(): Promise<void> {
    this.current ??= this.runOnce().finally(() => { this.current = undefined; });
    return this.current;
  }

  private async runOnce(): Promise<void> {
    const c = this.ctx.container!;
    if (c.running) return;
    const env: Record<string, string> = { WORKER_EXIT_WHEN_IDLE_S: "90", VERRANO_HOSTED: "true" };
    for (const k of PASS_THROUGH) { const v = this.env[k]; if (v) env[k] = v; }
    env.NEXT_PUBLIC_SUPABASE_URL = this.env.SUPABASE_URL;
    c.start({ image: c.images.base, instance: (this.env.INSTANCE ?? "standard-2") as "standard-2", enableInternet: true, env });
    // The worker exits by itself when idle; allow long exports before the platform steps in.
    await c.setInactivityTimeout(45 * 60_000);
    await c.monitor();
  }
}

async function hasWork(env: Env): Promise<boolean> {
  const h = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  const q = (table: string) => fetch(`${env.SUPABASE_URL}/rest/v1/${table}?select=id&status=in.(queued,preparing,generating,processing,rendering)&limit=1`, { headers: h })
    .then((r) => (r.ok ? r.json() : [])).then((rows) => Array.isArray(rows) && rows.length > 0).catch(() => false);
  const [g, r] = await Promise.all([q("generation_jobs"), q("render_jobs")]);
  return g || r;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/wake") {
      if (req.headers.get("authorization") !== `Bearer ${env.WAKE_SECRET}`) return new Response("forbidden", { status: 403 });
      ctx.waitUntil(env.RENDER.getByName("worker").wake());
      return new Response("ok");
    }
    return new Response("VERRANO render service");
  },
  async scheduled(_c: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if (await hasWork(env)) ctx.waitUntil(env.RENDER.getByName("worker").wake());
  },
} satisfies ExportedHandler<Env>;
