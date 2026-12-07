import { createWorkerContext } from "./context";
import { processGenerationJob, type GenerationJobRow } from "./generation";
import { processRenderJob, type RenderJobRow } from "./render";

/**
 * Long-running worker. Run with `npm run worker`. Safe to run several replicas:
 * jobs are claimed with FOR UPDATE SKIP LOCKED and a lease, so a crashed worker's jobs are picked up again.
 */
const ctx = createWorkerContext();
let stopping = false;
const inFlight = new Set<Promise<unknown>>();
const GEN_CONCURRENCY = Number(process.env.WORKER_GENERATION_CONCURRENCY ?? 4);
const RENDER_CONCURRENCY = Number(process.env.WORKER_RENDER_CONCURRENCY ?? 1);
let rendering = 0;
/** Cloud mode: exit after this many idle seconds so the container stops billing (0 = run forever). */
const EXIT_WHEN_IDLE_S = Number(process.env.WORKER_EXIT_WHEN_IDLE_S ?? 0);
let lastWork = Date.now();

function track<T>(p: Promise<T>) {
  inFlight.add(p);
  p.finally(() => inFlight.delete(p));
  return p;
}

async function generationLoop() {
  while (!stopping) {
    try {
      const { data, error } = await ctx.db.rpc("claim_generation_jobs", { p_worker: ctx.workerId, p_limit: GEN_CONCURRENCY, p_lease_seconds: 180 });
      if (error) throw new Error(error.message);
      const jobs = (data ?? []) as GenerationJobRow[];
      if (jobs.length) lastWork = Date.now();
      await Promise.all(jobs.map((j) => track(processGenerationJob(ctx, j).catch((e) => ctx.log("error", "generation crash", { job: j.id, error: String(e) })))));
      if (jobs.length === 0) await sleep(2000);
    } catch (e) {
      ctx.log("error", "generation loop error", { error: String(e) });
      await sleep(5000);
    }
  }
}

async function renderLoop() {
  while (!stopping) {
    try {
      if (rendering >= RENDER_CONCURRENCY) { await sleep(1000); continue; }
      const { data, error } = await ctx.db.rpc("claim_render_job", { p_worker: ctx.workerId, p_lease_seconds: 35 * 60 });
      if (error) throw new Error(error.message);
      const job = (data ?? [])[0] as RenderJobRow | undefined;
      if (!job) { await sleep(2000); continue; }
      lastWork = Date.now();
      rendering++;
      track(processRenderJob(ctx, job).finally(() => { rendering--; }));
    } catch (e) {
      ctx.log("error", "render loop error", { error: String(e) });
      await sleep(5000);
    }
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  ctx.log("info", `received ${signal}; finishing ${inFlight.size} in-flight jobs`);
  await Promise.race([Promise.allSettled([...inFlight]), sleep(60_000)]);
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

ctx.log("info", "worker started", { worker: ctx.workerId, dev_provider: process.env.ENABLE_DEV_TEST_PROVIDER === "true" });
void generationLoop();
void renderLoop();
if (EXIT_WHEN_IDLE_S > 0) {
  setInterval(() => {
    if (inFlight.size === 0 && rendering === 0 && Date.now() - lastWork > EXIT_WHEN_IDLE_S * 1000) void shutdown("idle");
  }, 5000);
}
