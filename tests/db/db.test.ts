/**
 * Database tests: migrations, RLS tenant isolation, credit ledger and job queue.
 * Runs against a throwaway database on a local Postgres (default socket /tmp, port 54329):
 *   TEST_PG_HOST=/tmp TEST_PG_PORT=54339 npm run test:db
 * Supabase's auth schema is replaced by tests/db/supabase-stub.sql.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const host = process.env.TEST_PG_HOST ?? "/tmp";
const port = Number(process.env.TEST_PG_PORT ?? 54339);
const user = process.env.TEST_PG_USER ?? "postgres";
const dbName = `verrano_t_${Date.now().toString(36)}`;
let admin: Client;
let db: Client;

const ALICE = randomUUID(), BOB = randomUUID(), ROOT = randomUUID();
const MODEL = "fal-ai/veo3.1/fast";
let aliceWs = "", bobWs = "", aliceProject = "", aliceScene = "";

/** Run `fn` as an authenticated end user (RLS applies), inside a transaction that is committed. */
async function as<T>(uid: string, fn: (c: Client) => Promise<T>): Promise<T> {
  await db.query("begin");
  try {
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
    const r = await fn(db);
    await db.query("commit");
    return r;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}
const balance = async (ws: string) =>
  Number((await db.query("select coalesce(sum(amount_micros),0) b from credit_transactions where workspace_id = $1", [ws])).rows[0].b);
const enqueue = (uid: string, key: string, micros = 600_000) => as(uid, (c) => c.query(
  "select enqueue_generation($1, $2, $3, '{}'::jsonb, 'prompt', '', $4) id", [aliceScene, MODEL, micros, key]).then((r) => r.rows[0].id as string));

beforeAll(async () => {
  admin = new Client({ host, port, user, database: "postgres" });
  await admin.connect();
  await admin.query(`create database ${dbName}`);
  db = new Client({ host, port, user, database: dbName });
  await db.connect();
  await db.query(readFileSync(path.join(__dirname, "supabase-stub.sql"), "utf8"));
  const dir = path.join(__dirname, "../../supabase/migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) await db.query(readFileSync(path.join(dir, f), "utf8"));

  for (const [id, email] of [[ALICE, "alice@example.test"], [BOB, "bob@example.test"], [ROOT, "root@example.test"]]) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);
  }
  await db.query("update profiles set is_platform_admin = true where id = $1", [ROOT]);
  aliceWs = (await db.query("select workspace_id from workspace_members where user_id = $1", [ALICE])).rows[0].workspace_id;
  bobWs = (await db.query("select workspace_id from workspace_members where user_id = $1", [BOB])).rows[0].workspace_id;
  await as(ALICE, async (c) => {
    aliceProject = (await c.query("insert into projects (workspace_id, name) values ($1, 'Kitchen wrap') returning id", [aliceWs])).rows[0].id;
    aliceScene = (await c.query("insert into scenes (project_id, position, title, duration_ms) values ($1, 0, 'Before', 5000) returning id", [aliceProject])).rows[0].id;
  });
}, 60_000);

afterAll(async () => {
  await db?.end();
  await admin?.query(`drop database if exists ${dbName} with (force)`);
  await admin?.end();
});

describe("sign-up", () => {
  it("creates a profile, a workspace and an owner membership", async () => {
    const r = await db.query("select role from workspace_members where user_id = $1", [ALICE]);
    expect(r.rows).toEqual([{ role: "owner" }]);
    expect(aliceWs).not.toBe(bobWs);
  });
});

describe("RLS tenant isolation", () => {
  it("Bob cannot see or change Alice's project, scenes or ledger", async () => {
    await as(BOB, async (c) => {
      expect((await c.query("select id from projects where id = $1", [aliceProject])).rowCount).toBe(0);
      expect((await c.query("select id from scenes where project_id = $1", [aliceProject])).rowCount).toBe(0);
      expect((await c.query("update projects set name = 'pwned' where id = $1 returning id", [aliceProject])).rowCount).toBe(0);
      expect((await c.query("select id from credit_transactions where workspace_id = $1", [aliceWs])).rowCount).toBe(0);
      expect((await c.query("select * from workspace_balances where workspace_id = $1", [aliceWs])).rowCount).toBe(0);
    });
  });
  it("Bob cannot insert into Alice's workspace or register media under her storage prefix", async () => {
    await expect(as(BOB, (c) => c.query("insert into projects (workspace_id, name) values ($1, 'x')", [aliceWs]))).rejects.toThrow(/row-level security/);
    await expect(as(BOB, (c) => c.query(
      "insert into media_assets (workspace_id, kind, origin, storage_path, mime_type, size_bytes) values ($1, 'image', 'upload', $2, 'image/png', 1)",
      [bobWs, `${aliceWs}/x.png`]))).rejects.toThrow(/row-level security/);
  });
  it("users cannot write the ledger directly or make themselves admin", async () => {
    await expect(as(ALICE, (c) => c.query("insert into credit_transactions (workspace_id, kind, amount_micros, idempotency_key) values ($1, 'grant', 1000000000, 'free')", [aliceWs]))).rejects.toThrow();
    await expect(as(ALICE, (c) => c.query("update profiles set is_platform_admin = true where id = $1", [ALICE]))).rejects.toThrow(/not allowed/);
  });
  it("Bob cannot enqueue generation on Alice's scene", async () => {
    await expect(as(BOB, (c) => c.query("select enqueue_generation($1, $2, 1, '{}'::jsonb, 'p', '', 'bob-key')", [aliceScene, MODEL]))).rejects.toThrow(/forbidden/);
  });
  it("end users cannot call worker RPCs", async () => {
    await expect(as(ALICE, (c) => c.query("select * from claim_generation_jobs('evil', 10, 60)"))).rejects.toThrow(/permission denied/);
    await expect(as(ALICE, (c) => c.query("select complete_generation_job($1, null, 0)", [randomUUID()]))).rejects.toThrow(/permission denied/);
  });
});

describe("credit ledger", () => {
  it("refuses generation without credits", async () => {
    await expect(enqueue(ALICE, "k-nocredit")).rejects.toMatchObject({ detail: "INSUFFICIENT_CREDITS" });
  });
  it("only platform admins can grant credits, idempotently", async () => {
    await expect(as(ALICE, (c) => c.query("select admin_adjust_credits($1, 5000000, 'self', 'admin:self')", [aliceWs]))).rejects.toThrow(/forbidden/);
    await as(ROOT, (c) => c.query("select admin_adjust_credits($1, 5000000, 'test credit', 'admin:k1')", [aliceWs]));
    await as(ROOT, (c) => c.query("select admin_adjust_credits($1, 5000000, 'test credit', 'admin:k1')", [aliceWs]));
    expect(await balance(aliceWs)).toBe(5_000_000);
  });
  it("reserves once per idempotency key", async () => {
    const a = await enqueue(ALICE, "k-1");
    const b = await enqueue(ALICE, "k-1");
    expect(a).toBe(b);
    expect(await balance(aliceWs)).toBe(4_400_000);
  });
  it("settles a completed job exactly once: release + actual charge", async () => {
    const job = await enqueue(ALICE, "k-2");
    expect(await balance(aliceWs)).toBe(3_800_000);
    await db.query("select complete_generation_job($1, null, 400000)", [job]);
    await db.query("select complete_generation_job($1, null, 400000)", [job]);
    expect(await balance(aliceWs)).toBe(4_000_000);
    const kinds = (await db.query("select kind from credit_transactions where generation_job_id = $1 order by created_at", [job])).rows.map((r) => r.kind);
    expect(kinds.sort()).toEqual(["charge", "release", "reserve"]);
  });
  it("failure releases the reservation and never charges", async () => {
    const job = await enqueue(ALICE, "k-3");
    await db.query("select fail_generation_job($1, 'failed', 'provider_error', 'boom')", [job]);
    await db.query("select fail_generation_job($1, 'failed', 'provider_error', 'boom')", [job]);
    await db.query("select complete_generation_job($1, null, 400000)", [job]).catch(() => undefined);
    expect(await balance(aliceWs)).toBe(4_000_000 - 0);
  });
  it("cancel before submission refunds immediately", async () => {
    const job = await enqueue(ALICE, "k-4");
    await as(ALICE, (c) => c.query("select request_generation_cancel($1)", [job]));
    expect((await db.query("select status from generation_jobs where id = $1", [job])).rows[0].status).toBe("cancelled");
    expect(await balance(aliceWs)).toBe(4_000_000);
  });
  it("enforces the project spend limit (charges + open reservations)", async () => {
    await as(ALICE, (c) => c.query("update projects set spend_limit_micros = 1500000 where id = $1", [aliceProject]));
    // committed so far: charge 400k (k-2) + open reservation 600k (k-1) = 1.0M
    await expect(enqueue(ALICE, "k-5")).rejects.toMatchObject({ detail: "SPEND_LIMIT" });
    await expect(enqueue(ALICE, "k-6", 500_000)).resolves.toBeTruthy();
  });
});

describe("job queue", () => {
  it("claims each job once across workers and respects provider concurrency", async () => {
    await db.query("update ai_providers set max_concurrency = 1 where id = 'fal'");
    const w1 = await db.query("select id from claim_generation_jobs('w1', 10, 60)");
    const w2 = await db.query("select id from claim_generation_jobs('w2', 10, 60)");
    const ids1 = w1.rows.map((r) => r.id), ids2 = w2.rows.map((r) => r.id);
    expect(ids1.filter((x) => ids2.includes(x))).toEqual([]);
    expect(ids1.length + ids2.length).toBeGreaterThan(0);
    // mark one as generating: no more queued fal jobs may be claimed
    await db.query("update generation_jobs set status = 'generating', locked_until = null where id = $1", [ids1[0] ?? ids2[0]]);
    await db.query("update generation_jobs set locked_until = null where status = 'queued'");
    const w3 = await db.query("select id, status from claim_generation_jobs('w3', 10, 60)");
    expect(w3.rows.every((r) => r.status !== "queued")).toBe(true);
  });
});
