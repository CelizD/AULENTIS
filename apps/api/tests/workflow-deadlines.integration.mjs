import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { processWorkflowDeadline } from "@aulentis/database/security/workflow-deadlines.mjs";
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
test("AT-F09.05: SLA snapshots, temporal delegation, revocation, expiry, escalation and isolation", async () => {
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
    const invite = async (role) => {
      const subject = "sla-" + role + "-" + randomUUID();
      const i = await store.invite(admin, subject, role);
      const token = await store.login(
        B,
        { subject, mfa: true, sid: randomUUID() },
        i.token,
      );
      return { subject, token };
    };
    const owner = await invite("requester"),
      original = await invite("reviewer"),
      delegate = await invite("reviewer"),
      backup = await invite("reviewer");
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
          name: "Prueba SLA",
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
          name: "Aprobación SLA",
          nodes: [
            { id: "inicio", type: "start", label: "Inicio", config: {} },
            {
              id: "revision",
              type: "approval",
              label: "Revisión",
              config: { role: "reviewer", separation: true },
            },
            { id: "fin", type: "end", label: "Fin", config: {} },
            { id: "rechazo", type: "end", label: "Rechazado", config: {} },
          ],
          edges: [
            { from: "inicio", to: "revision", route: "next" },
            { from: "revision", to: "fin", route: "approve" },
            { from: "revision", to: "rechazo", route: "reject" },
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
    const root = "/api/v1/flow-deadlines",
      runs = "/api/v1/flow-runs",
      tasks = "/api/v1/flow-tasks";
    const def = {
      workflowId: workflow,
      workflowRevision: 2,
      nodeId: "revision",
      expectedRevision: 0,
      calendar: "continuous",
      slaSeconds: 120,
      escalationSubject: null,
    };
    const policy = (data, token = admin) =>
      call(token, root + "/policies", data);
    const dashboard = async () => ok(await call(admin, root));
    const start = async () => {
      const id = randomUUID();
      return ok(
        await call(admin, runs + "/" + id + "/start", {
          workflowId: workflow,
          triggerId,
          triggerRevision: 1,
          requesterSubject: owner.subject,
          assignments: { revision: original.subject },
          event: { kind: "api_event", name: "demo.received" },
          values: { eligible: true },
        }),
        201,
      );
    };
    const decide = (task, token, outcome = "approve") =>
      call(token, tasks + "/" + task.task_id + "/decide", {
        decisionId: randomUUID(),
        expectedRevision: task.revision,
        outcome,
      });
    const grant = (
      task,
      durationSeconds,
      who = delegate.subject,
      token = admin,
      delegationId = randomUUID(),
    ) =>
      call(token, root + "/" + task.task_id + "/delegate", {
        delegationId,
        expectedRevision: task.revision,
        delegateSubject: who,
        durationSeconds,
      });
    const inbox = async (token) => (await ok(await call(token, tasks))).items;
    await reject(await policy(def, weak), 403);
    await reject(await policy(def, other), 404);
    await reject(
      await policy({ ...def, escalationSubject: owner.subject }),
      403,
    );
    await ok(await policy(def));
    await reject(await policy(def), 409);
    const old = await start();
    assert.equal(
      (await dashboard()).tasks.find((t) => t.task_id === old.task_id)
        .policy_revision,
      1,
    );
    assert.ok(
      (await inbox(original.token)).some((t) => t.task_id === old.task_id),
    );
    await reject(await grant(old, 1, delegate.subject, original.token), 403);
    await reject(await grant(old, 1, owner.subject), 403);
    await reject(await grant(old, 200), 409);
    const g = await ok(await grant(old, 1));
    assert.ok(
      (await inbox(delegate.token)).some((t) => t.task_id === old.task_id),
    );
    assert.ok(
      !(await inbox(original.token)).some((t) => t.task_id === old.task_id),
    );
    await reject(await decide(old, original.token), 403);
    await reject(await grant(old, 5), 409);
    await sleep(1200);
    await reject(await decide(old, delegate.token), 403);
    assert.ok(
      (await inbox(original.token)).some((t) => t.task_id === old.task_id),
    );
    const g2 = await ok(await grant(old, 30));
    assert.notEqual(g.delegation_id, g2.delegation_id);
    await ok(await call(admin, root + "/" + g2.delegation_id + "/revoke", {}));
    await reject(await decide(old, delegate.token), 403);
    const g3 = await ok(await grant(old, 30));
    const replay = await ok(
      await grant(old, 30, delegate.subject, admin, g3.delegation_id),
    );
    assert.equal(replay.replayed, true);
    assert.equal(
      (await ok(await decide(old, delegate.token), 201)).state,
      "completed",
    );
    const stable = await start();
    // A later policy revision cannot change the pinned deadline of an existing task.
    await ok(
      await policy({
        ...def,
        expectedRevision: 1,
        slaSeconds: 1,
        escalationSubject: backup.subject,
      }),
    );
    assert.equal(
      (await dashboard()).tasks.find((t) => t.task_id === stable.task_id)
        .policy_revision,
      1,
    );
    const escalated = await start();
    assert.equal(
      (await dashboard()).tasks.find((t) => t.task_id === escalated.task_id)
        .policy_revision,
      2,
    );
    await sleep(1200);
    await reject(await decide(escalated, original.token), 403);
    await reject(await decide(escalated, backup.token), 403);
    // Even a valid original session cannot bypass the expired SLA via SQL.
    const guarded = await pool.connect();
    try {
      await guarded.query("BEGIN");
      await guarded.query("SELECT set_config('app.institution_id',$1,true)", [
        B,
      ]);
      await assert.rejects(
        guarded.query(
          "INSERT INTO aulentis.workflow_decisions(institution_id,decision_id,run_id,task_id,expected_revision,outcome,actor_subject,session_hash,membership_revision) SELECT $1,$2,$3,$4,1,'approve',m.subject,s.token_hash,m.revision FROM aulentis.memberships m JOIN aulentis.sessions s USING(institution_id,subject) WHERE m.institution_id=$1 AND s.token_hash=$5",
          [
            B,
            randomUUID(),
            escalated.runId,
            escalated.task_id,
            hash(original.token.split(".")[1]),
          ],
        ),
        { code: "23514" },
      );
      await guarded.query("ROLLBACK");
    } finally {
      guarded.release();
    }
    const claims = await Promise.all([
      processWorkflowDeadline(pool, B),
      processWorkflowDeadline(pool, B),
    ]);
    assert.deepEqual(claims.sort(), [false, true]);
    assert.ok(
      (await inbox(backup.token)).some(
        (t) => t.task_id === escalated.task_id && t.escalated,
      ),
    );
    await reject(await decide(escalated, original.token), 403);
    assert.equal(
      (await ok(await decide(escalated, backup.token, "reject"), 201)).node_id,
      "rechazo",
    );
    await ok(await policy({ ...def, expectedRevision: 2, slaSeconds: 1 }));
    const exp = await start();
    await sleep(1200);
    assert.equal(await processWorkflowDeadline(pool, B), true);
    assert.equal(await processWorkflowDeadline(pool, B), false);
    const result = await ok(await call(admin, runs + "/" + exp.runId));
    assert.equal(result.state, "failed");
    assert.equal(result.error_code, "DEADLINE_EXPIRED");
    assert.equal(result.revision, 2);
    assert.equal(
      (await dashboard()).tasks.find((t) => t.task_id === exp.task_id).outcome,
      "expired",
    );
    // A pinned substitute whose membership is suspended cannot acquire authority.
    await ok(
      await policy({
        ...def,
        expectedRevision: 3,
        slaSeconds: 1,
        escalationSubject: backup.subject,
      }),
    );
    const unavailable = await start();
    const backupMembership = (await store.membershipDetails(admin)).find(
      (m) => m.subject === backup.subject,
    );
    await store.manageMembership(admin, {
      action: "suspend",
      subject: backup.subject,
      revision: backupMembership.revision,
    });
    await sleep(1200);
    assert.equal(await processWorkflowDeadline(pool, B), true);
    assert.equal(
      (await ok(await call(admin, runs + "/" + unavailable.runId))).error_code,
      "DEADLINE_EXPIRED",
    );
    assert.equal(await processWorkflowDeadline(pool, B), false);
    assert.ok(
      !(await ok(await call(other, root))).policies.some(
        (p) => p.workflow_id === workflow,
      ),
    );
    await reject(await call(owner.token, root), 403);
    assert.equal((await call(admin, "/auth/flow-deadlines")).status, 200);
    const raw = await pool.connect();
    try {
      await raw.query("BEGIN");
      await raw.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      const calendar = (
        await raw.query(
          "SELECT aulentis.workflow_due_at('2026-12-11T23:59:30Z',60,'weekdays_utc') AS due",
        )
      ).rows[0].due;
      assert.equal(calendar.toISOString(), "2026-12-14T00:00:30.000Z");
      await assert.rejects(
        raw.query(
          "INSERT INTO aulentis.workflow_task_expirations(institution_id,task_id,run_id,expected_revision) VALUES($1,$2,$3,1)",
          [B, stable.task_id, stable.runId],
        ),
        { code: "23514" },
      );
      await raw.query("ROLLBACK");
      await raw.query("BEGIN");
      await raw.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      assert.equal(
        (
          await raw.query(
            "SELECT count(*)::int AS n FROM aulentis.workflow_task_deadlines WHERE task_id=$1",
            [exp.task_id],
          )
        ).rows[0].n,
        0,
      );
      await raw.query("ROLLBACK");
    } finally {
      raw.release();
    }
    // Leave no pending fixture for the following integrated worker suite.
    await ok(await decide(stable, original.token), 201);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
