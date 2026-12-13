import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
test("AT-F09.03: assigned tasks, segregation, idempotence, atomic transitions and isolation", async () => {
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
    const admin = await login(A, "admin-synthetic-a"),
      other = await login(B, "admin-synthetic-b"),
      weak = await login(A, "admin-synthetic-a", false);
    // F03 deliberately suspends reviewer-synthetic-a earlier in the shared CI DB.
    // Provision dedicated participants without reactivating a suspended identity.
    const requesterSubject = "flow-requester-" + randomUUID();
    const reviewerSubject = "flow-reviewer-" + randomUUID();
    const requesterInvite = await store.invite(
      admin,
      requesterSubject,
      "requester",
    );
    const reviewerInvite = await store.invite(
      admin,
      reviewerSubject,
      "reviewer",
    );
    const requester = await store.login(
      A,
      { subject: requesterSubject, mfa: true, sid: randomUUID() },
      requesterInvite.token,
    );
    const reviewer = await store.login(
      A,
      { subject: reviewerSubject, mfa: true, sid: randomUUID() },
      reviewerInvite.token,
    );
    const weakReviewer = await login(A, reviewerSubject, false);
    const entity = randomUUID(),
      workflow = randomUUID(),
      base = "/api/v1/workflows/" + workflow,
      studio = "/api/v1/studio/entities/" + entity;
    const entityDraft = {
      contractVersion: 1,
      entityId: entity,
      name: "Flujo ficticio",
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
            {
              field: {
                key: "denominator",
                label: "Denominador",
                type: "integer",
                required: true,
              },
            },
          ],
        },
      ],
    };
    await ok(
      await call(admin, studio + "/draft", {
        expectedRevision: 0,
        draft: entityDraft,
      }),
    );
    await ok(await call(admin, studio + "/publish", { expectedRevision: 1 }));
    const draft = {
      contractVersion: 1,
      entityId: entity,
      schemaRevision: 2,
      name: "Solicitud <sintética>",
      nodes: [
        { id: "inicio", type: "start", label: "Inicio", config: {} },
        {
          id: "condicion",
          type: "condition",
          label: "Evaluar elegibilidad",
          config: { source: "$eligible" },
        },
        {
          id: "preparar",
          type: "task",
          label: "Preparar",
          config: { role: "requester" },
        },
        {
          id: "aprobacion",
          type: "approval",
          label: "Revisión",
          config: { role: "reviewer", separation: true },
        },
        {
          id: "accion",
          type: "action",
          label: "Notificar",
          config: { action: "notification_requested" },
        },
        { id: "fin", type: "end", label: "Fin", config: {} },
        { id: "rechazo", type: "end", label: "Rechazo", config: {} },
      ],
      edges: [
        { from: "inicio", to: "condicion", route: "next" },
        { from: "condicion", to: "preparar", route: "true" },
        { from: "preparar", to: "aprobacion", route: "next" },
        { from: "condicion", to: "rechazo", route: "false" },
        { from: "aprobacion", to: "accion", route: "approve" },
        { from: "aprobacion", to: "rechazo", route: "reject" },
        { from: "accion", to: "fin", route: "next" },
      ],
    };

    const triggerId = randomUUID();
    await ok(
      await call(admin, base + "/draft", { expectedRevision: 0, draft }),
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
      assignments: {
        preparar: requesterSubject,
        aprobacion: reviewerSubject,
      },
      event: { kind: "api_event", name: "demo.received" },
      values: { eligible: true },
    };
    const runId = randomUUID(),
      runBase = "/api/v1/flow-runs",
      taskBase = "/api/v1/flow-tasks";
    const start = (id = runId, data = input, token = admin, extra = {}) =>
      call(token, runBase + "/" + id + "/start", data, extra);
    const decide = (
      token,
      taskId,
      outcome,
      expectedRevision,
      decisionId = randomUUID(),
      extra = {},
    ) =>
      call(
        token,
        taskBase + "/" + taskId + "/decide",
        { decisionId, expectedRevision, outcome },
        extra,
      );
    await reject(await start(randomUUID(), input, requester), 403);
    await reject(await start(randomUUID(), input, weak), 403);
    await reject(await start(randomUUID(), input, other), 404);
    await reject(
      await start(randomUUID(), input, admin, { "x-context-binding": "wrong" }),
      409,
    );
    await reject(
      await start(randomUUID(), {
        ...input,
        assignments: { ...input.assignments, aprobacion: "admin-synthetic-a" },
      }),
      403,
    );
    await reject(
      await start(randomUUID(), {
        ...input,
        event: { kind: "api_event", name: "demo.other" },
      }),
      409,
      "TRIGGER_NOT_MATCHED",
    );
    const r = await ok(await start(), 201);
    assert.equal(r.state, "waiting_task");
    assert.equal(r.node_id, "preparar");
    assert.equal(r.revision, 1);
    assert.equal((await ok(await start())).replayed, true);
    await reject(
      await start(runId, { ...input, values: { eligible: false } }),
      409,
      "RUN_ID_CONFLICT",
    );
    assert.equal(
      (await ok(await call(requester, taskBase))).items[0].task_id,
      r.task_id,
    );
    assert.equal((await ok(await call(reviewer, taskBase))).items.length, 0);
    assert.equal((await ok(await call(other, taskBase))).items.length, 0);
    await reject(await decide(admin, r.task_id, "complete", 1), 403);
    await reject(await decide(other, r.task_id, "complete", 1), 404);
    await reject(await decide(requester, r.task_id, "approve", 1), 400);
    const firstId = randomUUID();
    const first = await ok(
      await decide(requester, r.task_id, "complete", 1, firstId),
      201,
    );
    assert.equal(first.state, "waiting_task");
    assert.equal(first.node_id, "aprobacion");
    assert.equal(first.revision, 2);
    assert.equal(
      (await ok(await decide(requester, r.task_id, "complete", 1, firstId)))
        .replayed,
      true,
    );
    await reject(await decide(requester, r.task_id, "complete", 1), 409);
    await reject(await decide(admin, first.task_id, "approve", 2), 403);
    await reject(await decide(requester, first.task_id, "approve", 2), 403);
    await reject(await decide(weakReviewer, first.task_id, "approve", 2), 403);
    await reject(await decide(reviewer, first.task_id, "approve", 1), 409);
    assert.equal(
      (await ok(await call(reviewer, taskBase))).items.find(
        (x) => x.run_id === runId,
      ).task_id,
      first.task_id,
    );
    const ui = await call(reviewer, "/auth/flow-tasks");
    assert.equal(ui.status, 200);
    assert.match(await ui.text(), /Aprobar/);
    const winnerId = randomUUID(),
      loserId = randomUUID();
    const race = await Promise.all([
      decide(reviewer, first.task_id, "approve", 2, winnerId),
      decide(reviewer, first.task_id, "reject", 2, loserId),
    ]);
    assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
    const winning = await race.find((r) => r.status === 201).json();
    assert.equal(winning.revision, 3);
    assert.ok(["waiting_action", "completed"].includes(winning.state));
    const detail = await ok(await call(admin, runBase + "/" + runId));
    assert.equal(detail.history.length, 3);
    assert.equal(detail.decisions.length, 2);
    assert.equal(detail.decisions[1].actor_subject, reviewerSubject);
    assert.equal(Object.hasOwn(detail, "input"), false);
    assert.equal(Object.hasOwn(detail, "assignments"), false);
    const owner = await ok(await call(requester, runBase + "/" + runId));
    assert.equal(Object.hasOwn(owner.decisions[0], "actor_subject"), false);
    await reject(await call(other, runBase + "/" + runId), 404);
    await reject(await call(reviewer, runBase + "/" + runId), 404);
    assert.equal((await ok(await call(reviewer, taskBase))).items.length, 0);
    // Deterministic paths: rejection completes, approval stops at worker action.
    for (const outcome of ["approve", "reject"]) {
      const run = await ok(await start(randomUUID(), input), 201);
      const approval = await ok(
        await decide(requester, run.task_id, "complete", 1),
        201,
      );
      const done = await ok(
        await decide(reviewer, approval.task_id, outcome, 2),
        201,
      );
      assert.equal(
        done.state,
        outcome === "approve" ? "waiting_action" : "completed",
      );
      assert.equal(done.node_id, outcome === "approve" ? "accion" : "rechazo");
    }
    const direct = await ok(
      await start(randomUUID(), { ...input, values: { eligible: false } }),
      201,
    );
    assert.equal(direct.state, "completed");
    // A same-role starter cannot be its own approver, even with MFA.
    const adminFlow = randomUUID(),
      adminTrigger = randomUUID(),
      ab = "/api/v1/workflows/" + adminFlow;
    const adminDraft = structuredClone(draft);
    adminDraft.nodes.find((n) => n.id === "aprobacion").config.role = "admin";
    await ok(
      await call(admin, ab + "/draft", {
        expectedRevision: 0,
        draft: adminDraft,
      }),
      201,
    );
    await ok(await call(admin, ab + "/publish", { expectedRevision: 1 }), 201);
    await ok(
      await call(admin, ab + "/triggers/" + adminTrigger + "/register", {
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
    await reject(
      await start(randomUUID(), {
        ...input,
        workflowId: adminFlow,
        triggerId: adminTrigger,
        assignments: { ...input.assignments, aprobacion: "admin-synthetic-a" },
      }),
      403,
    );
    const isolated = await ok(await start(randomUUID(), input), 201);
    const pending = await ok(
      await decide(requester, isolated.task_id, "complete", 1),
      201,
    );
    const guardSql = `INSERT INTO aulentis.workflow_decisions(institution_id,decision_id,run_id,task_id,expected_revision,outcome,actor_subject,session_hash,membership_revision)
      SELECT $1,$2,$3,$4,2,'approve',m.subject,s.token_hash,m.revision FROM aulentis.memberships m JOIN aulentis.sessions s USING(institution_id,subject) WHERE m.institution_id=$1 AND s.token_hash=$5`;
    const sql = await pool.connect();
    try {
      // Direct SQL cannot use another actor's session or omit the atomic next transition.
      await sql.query("BEGIN");
      await sql.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      await assert.rejects(
        sql.query(guardSql, [
          A,
          randomUUID(),
          isolated.runId,
          pending.task_id,
          hash(admin.split(".")[1]),
        ]),
        { code: "23514" },
      );
      await sql.query("ROLLBACK");
      await sql.query("BEGIN");
      await sql.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      assert.equal(
        (
          await sql.query(guardSql, [
            A,
            randomUUID(),
            isolated.runId,
            pending.task_id,
            hash(reviewer.split(".")[1]),
          ])
        ).rowCount,
        1,
      );
      await assert.rejects(sql.query("COMMIT"), { code: "23514" });
    } finally {
      sql.release();
    }
    const confirmed = await ok(
      await call(admin, runBase + "/" + isolated.runId),
    );
    assert.equal(confirmed.revision, 2);
    assert.equal(confirmed.decisions.length, 1);
    const form = await fetch(
      origin + "/auth/flow-tasks/" + pending.task_id + "/decide",
      {
        method: "POST",
        headers: {
          cookie: "aul-session=" + reviewer,
          origin,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          context_binding: hash(reviewer),
          decision_id: randomUUID(),
          expected_revision: "2",
          outcome: "reject",
        }),
        redirect: "manual",
      },
    );
    assert.equal(form.status, 303, await form.clone().text());
    assert.equal(
      (await ok(await call(admin, runBase + "/" + isolated.runId))).state,
      "completed",
    );
    const guard = await pool.connect();
    try {
      await guard.query("BEGIN");
      await guard.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      assert.equal(
        (
          await guard.query(
            "SELECT run_id FROM aulentis.workflow_runs WHERE run_id=$1",
            [runId],
          )
        ).rowCount,
        0,
      );
      await guard.query("ROLLBACK");
      await guard.query("BEGIN");
      await guard.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      assert.equal(
        (
          await guard.query(
            "SELECT decision_id FROM aulentis.workflow_decisions WHERE run_id=$1",
            [runId],
          )
        ).rowCount,
        2,
      );
      await assert.rejects(
        guard.query(
          "UPDATE aulentis.workflow_tasks SET assigned_subject='admin-synthetic-a' WHERE run_id=$1",
          [runId],
        ),
        { code: "42501" },
      );
      await guard.query("ROLLBACK");
    } finally {
      guard.release();
    }
  } finally {
    server.close();
    await once(server, "close");
    await pool.end();
  }
});
