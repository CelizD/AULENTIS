import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  claimWorkflowAction,
  finishWorkflowAction,
  processWorkflowAction,
} from "@aulentis/database/security/workflow-actions.mjs";
import { once } from "node:events";
import { createApi } from "../index.mjs";
import { securityHandler } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import {
  createSecurityStore,
  hash,
} from "@aulentis/database/security/store.mjs";
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
test("AT-F09.04: durable leases, crash recovery, retry, dead letter, cancellation and isolation", async () => {
  const pool = createPool(process.env.TEST_RUNTIME_URL),
    store = createSecurityStore(pool);
  let handler;
  const server = createApi({
    security: (...args) => handler(...args),
    logger: () => {},
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  handler = securityHandler(
    {
      issuer: "http://127.0.0.1:39032/realms/aulentis-test",
      origin,
      clientId: "aulentis-test",
      synthetic: true,
    },
    store,
  );
  const login = (tenant, subject, mfa = true) =>
    store.login(tenant, { subject, mfa, sid: randomUUID() });
  const call = (token, path, data, extra = {}) =>
    fetch(origin + path, {
      method: data === undefined ? "GET" : "POST",
      headers: {
        cookie: "aul-session=" + token,
        origin,
        "content-type": "application/json",
        "x-context-binding": hash(token),
        ...extra,
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: "manual",
    });
  const ok = async (res, status = 200) => {
    assert.equal(res.status, status, await res.clone().text());
    return res.json();
  };
  const reject = async (res, status, code) => {
    assert.equal(res.status, status, await res.clone().text());
    if (code) {
      const json = await res.json();
      assert.equal(json.code ?? json.error, code);
    }
  };
  try {
    const admin = await login(B, "admin-synthetic-b"),
      other = await login(A, "admin-synthetic-a"),
      weak = await login(B, "admin-synthetic-b", false);
    const requesterSubject = "action-requester-" + randomUUID();
    const invitation = await store.invite(admin, requesterSubject, "requester");
    const requester = await store.login(
      B,
      { subject: requesterSubject, mfa: true, sid: randomUUID() },
      invitation.token,
    );
    const entity = randomUUID(),
      workflow = randomUUID(),
      triggerId = randomUUID();
    const studio = "/api/v1/studio/entities/" + entity,
      base = "/api/v1/workflows/" + workflow;
    await ok(
      await call(admin, studio + "/draft", {
        expectedRevision: 0,
        draft: {
          contractVersion: 1,
          entityId: entity,
          name: "Cola ficticia",
          sections: [
            {
              key: "general",
              label: "General",
              fields: [
                {
                  field: {
                    key: "eligible",
                    label: "Elegible",
                    type: "boolean",
                    required: true,
                  },
                },
              ],
            },
          ],
        },
      }),
    );
    await ok(await call(admin, studio + "/publish", { expectedRevision: 1 }));
    await ok(
      await call(admin, base + "/draft", {
        expectedRevision: 0,
        draft: {
          contractVersion: 1,
          entityId: entity,
          schemaRevision: 2,
          name: "Dos acciones",
          nodes: [
            { id: "inicio", type: "start", label: "Inicio", config: {} },
            {
              id: "marca",
              type: "action",
              label: "Marca",
              config: { action: "audit_marker" },
            },
            {
              id: "aviso",
              type: "action",
              label: "Aviso",
              config: { action: "notification_requested" },
            },
            { id: "fin", type: "end", label: "Fin", config: {} },
          ],
          edges: [
            { from: "inicio", to: "marca", route: "next" },
            { from: "marca", to: "aviso", route: "next" },
            { from: "aviso", to: "fin", route: "next" },
          ],
        },
      }),
      201,
    );
    await ok(
      await call(admin, base + "/publish", { expectedRevision: 1 }),
      201,
    );
    await ok(
      await call(admin, base + "/triggers/" + triggerId + "/register", {
        expectedRevision: 0,
        workflowRevision: 2,
        definition: {
          contractVersion: 1,
          kind: "api_event",
          config: { name: "demo.received" },
        },
      }),
      201,
    );
    const input = {
      workflowId: workflow,
      triggerId,
      triggerRevision: 1,
      requesterSubject,
      assignments: {},
      event: { kind: "api_event", name: "demo.received" },
      values: { eligible: true },
    };
    const runs = "/api/v1/flow-runs",
      jobs = "/api/v1/flow-jobs";
    const start = async () => {
      const id = randomUUID();
      const r = await ok(
        await call(admin, runs + "/" + id + "/start", input),
        201,
      );
      assert.equal(r.state, "waiting_action");
      return id;
    };
    const detail = async (id) => ok(await call(admin, runs + "/" + id));
    const list = async () => ok(await call(admin, jobs));
    const find = async (id, node = "marca") =>
      (await list()).items.find((j) => j.run_id === id && j.node_id === node);
    const cancel = (id, revision, token = admin, extra = {}) =>
      call(
        token,
        jobs + "/" + id + "/cancel",
        { expectedRevision: revision },
        extra,
      );
    async function inspect(id) {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query("SELECT set_config('app.institution_id',$1,true)", [B]);
        const receipts = (
          await c.query(
            "SELECT kind FROM aulentis.workflow_action_effects WHERE run_id=$1 ORDER BY kind",
            [id],
          )
        ).rows;
        const events = (
          await c.query(
            "SELECT e.state,e.attempts FROM aulentis.workflow_action_events e JOIN aulentis.workflow_action_jobs j USING(institution_id,job_id) WHERE j.run_id=$1 ORDER BY e.created_at",
            [id],
          )
        ).rows;
        return { receipts, events };
      } finally {
        await c.query("ROLLBACK");
        c.release();
      }
    }
    const id = await start(),
      first = await find(id);
    assert.equal(first.state, "queued");
    assert.equal(first.attempts, 0);
    await reject(await call(requester, jobs), 403);
    await reject(await call(weak, jobs), 403);
    assert.ok(
      !(await ok(await call(other, jobs))).items.some(
        (j) => j.job_id === first.job_id,
      ),
    );
    await reject(await cancel(first.job_id, 1, other), 404);
    await reject(await cancel(first.job_id, 1, requester), 403);
    await reject(await cancel(first.job_id, 2), 409);
    await reject(
      await cancel(first.job_id, 1, admin, { "x-context-binding": "wrong" }),
      409,
    );
    assert.equal((await call(admin, "/auth/flow-jobs")).status, 200);
    assert.ok(!JSON.stringify(await list()).includes("lease_token"));
    const claims = await Promise.all([
      claimWorkflowAction(pool, B, { leaseMs: 1000 }),
      claimWorkflowAction(pool, B, { leaseMs: 1000 }),
    ]);
    const initial = claims.find(Boolean);
    assert.equal(claims.filter(Boolean).length, 1);
    assert.equal(initial.jobId, first.job_id);
    assert.equal(await claimWorkflowAction(pool, B), null);
    const raw = await pool.connect();
    try {
      await raw.query("BEGIN");
      await raw.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      await assert.rejects(
        raw.query(
          "INSERT INTO aulentis.workflow_action_events(institution_id,job_id,state,attempts) VALUES($1,$2,'leased',1)",
          [B, initial.jobId],
        ),
        { code: "23514" },
      );
      await raw.query("ROLLBACK");
      await raw.query("BEGIN");
      await raw.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      await raw.query(
        "INSERT INTO aulentis.workflow_action_effects(institution_id,job_id,run_id,kind,lease_token) VALUES($1,$2,$3,'audit_marker',$4)",
        [B, initial.jobId, id, initial.leaseToken],
      );
      // A receipt by itself cannot commit; job and run transitions must be atomic.
      await assert.rejects(raw.query("COMMIT"), { code: "23514" });
      await raw.query("ROLLBACK");
    } finally {
      raw.release();
    }
    assert.equal((await inspect(id)).receipts.length, 0);
    await sleep(1100);
    const recovered = await claimWorkflowAction(pool, B);
    assert.equal(recovered.jobId, initial.jobId);
    assert.equal(recovered.attempt, 2);
    assert.notEqual(recovered.leaseToken, initial.leaseToken);
    assert.equal(
      await finishWorkflowAction(pool, B, initial.jobId, initial.leaseToken),
      false,
    );
    assert.equal(
      await finishWorkflowAction(
        pool,
        B,
        recovered.jobId,
        recovered.leaseToken,
      ),
      true,
    );
    assert.equal(
      await finishWorkflowAction(
        pool,
        B,
        recovered.jobId,
        recovered.leaseToken,
      ),
      false,
    );
    assert.equal((await detail(id)).revision, 2);
    assert.equal((await find(id, "aviso")).state, "queued");
    assert.equal(await processWorkflowAction(pool, B), true);
    assert.equal((await detail(id)).state, "completed");
    assert.deepEqual(
      (await inspect(id)).receipts.map((x) => x.kind),
      ["audit_marker", "notification_requested"],
    );
    assert.equal(await processWorkflowAction(pool, B), false);
    const failed = await start();
    for (let attempt = 1; attempt <= 3; attempt++) {
      const c = await claimWorkflowAction(pool, B);
      assert.equal(c.attempt, attempt);
      assert.equal(
        await finishWorkflowAction(pool, B, c.jobId, c.leaseToken, {
          outcome: "retry",
        }),
        true,
      );
      if (attempt < 3) {
        assert.equal(await claimWorkflowAction(pool, B), null);
        await sleep(2 ** (attempt - 1) * 1000 + 120);
      }
    }
    assert.equal((await find(failed)).state, "dead_letter");
    assert.equal((await detail(failed)).state, "failed");
    assert.equal((await detail(failed)).error_code, "WORKER_EXHAUSTED");
    assert.equal((await inspect(failed)).receipts.length, 0);
    const crashed = await start();
    for (let attempt = 1; attempt <= 3; attempt++) {
      assert.equal(
        (await claimWorkflowAction(pool, B, { leaseMs: 1000 })).attempt,
        attempt,
      );
      await sleep(1100);
    }
    assert.deepEqual(await claimWorkflowAction(pool, B), {
      kind: "dead_letter",
    });
    assert.equal((await detail(crashed)).error_code, "LEASE_EXHAUSTED");
    const queued = await start(),
      q = await find(queued);
    assert.equal((await ok(await cancel(q.job_id, 1))).replayed, false);
    assert.equal((await ok(await cancel(q.job_id, 1))).replayed, true);
    assert.equal((await detail(queued)).state, "cancelled");
    const leased = await start(),
      l = await claimWorkflowAction(pool, B);
    await ok(await cancel(l.jobId, 1));
    assert.equal(
      await finishWorkflowAction(pool, B, l.jobId, l.leaseToken),
      false,
    );
    assert.equal((await detail(leased)).state, "cancelled");
    assert.equal((await inspect(leased)).receipts.length, 0);
    assert.equal(await claimWorkflowAction(pool, B), null);
    await reject(await cancel(first.job_id, 1), 409);
    assert.ok(
      (await inspect(id)).events.some(
        (e) => e.state === "leased" && e.attempts === 2,
      ),
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
