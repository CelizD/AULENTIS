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
test("AT-F09.02: versioned triggers, isolated previews, immutable rows and no effects", async () => {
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
      requester = await login(A, "requester-synthetic-a"),
      weak = await login(A, "admin-synthetic-a", false);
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
        { from: "condicion", to: "aprobacion", route: "true" },
        { from: "condicion", to: "rechazo", route: "false" },
        { from: "aprobacion", to: "accion", route: "approve" },
        { from: "aprobacion", to: "rechazo", route: "reject" },
        { from: "accion", to: "fin", route: "next" },
      ],
    };

    const id = randomUUID(),
      triggers = base + "/triggers",
      sim = base + "/simulate";
    const register = (
      triggerId,
      definition,
      expectedRevision = 0,
      workflowRevision = 3,
      token = admin,
      extra = {},
    ) =>
      call(
        token,
        triggers + "/" + triggerId + "/register",
        { expectedRevision, workflowRevision, definition },
        extra,
      );
    const trigger = (kind, config) => ({ contractVersion: 1, kind, config });
    const changed = trigger("record_changed", { field: "eligible" });
    const event = { kind: "record_changed", changedFields: ["eligible"] };
    const candidate = (workflowRevision, overrides = {}) => ({
      source: "candidate",
      workflowRevision,
      trigger: changed,
      event,
      values: { eligible: true },
      decisions: {},
      ...overrides,
    });
    const registered = (overrides = {}) => ({
      source: "registered",
      triggerId: id,
      triggerRevision: 1,
      event,
      values: { eligible: true },
      decisions: {},
      ...overrides,
    });
    const badCondition = structuredClone(draft);
    badCondition.nodes[1].config.source = "$missing";
    await ok(
      await call(admin, base + "/draft", {
        expectedRevision: 0,
        draft: badCondition,
      }),
      201,
    );
    const invalid = await ok(await call(admin, sim, candidate(1)));
    assert.equal(invalid.status, "invalid_workflow");
    assert.equal(invalid.error.code, "WORKFLOW_CONDITION_INVALID");
    await reject(
      await register(id, changed, 0, 1),
      409,
      "WORKFLOW_NOT_PUBLISHED",
    );
    await ok(
      await call(admin, base + "/draft", { expectedRevision: 1, draft }),
      201,
    );
    await ok(
      await call(admin, base + "/publish", { expectedRevision: 2 }),
      201,
    );
    await reject(await register(id, changed, 0, 3, other), 404);
    await reject(await register(id, changed, 0, 3, requester), 403);
    await reject(await register(id, changed, 0, 3, weak), 403);
    await reject(
      await register(id, changed, 0, 3, admin, {
        "x-context-binding": "wrong",
      }),
      409,
      "STALE_CONTEXT",
    );
    await reject(
      await register(id, changed, 0, 3, admin, {
        origin: "https://invalid.example",
      }),
      403,
    );
    await reject(
      await register(id, trigger("record_changed", { field: "missing" })),
      400,
      "TRIGGER_FIELD",
    );
    await reject(
      await register(id, trigger("scheduled_date", { date: "2026-02-30" })),
      400,
      "TRIGGER_DATE",
    );
    const first = await ok(await register(id, changed), 201);
    assert.equal(first.revision, 1);
    assert.equal(first.workflow_revision, 3);
    const dateId = randomUUID(),
      apiId = randomUUID();
    await ok(
      await register(dateId, trigger("scheduled_date", { date: "2026-12-13" })),
      201,
    );
    await ok(
      await register(apiId, trigger("api_event", { name: "demo.received" })),
      201,
    );
    const races = await Promise.all([
      register(id, changed, 1),
      register(id, changed, 1),
    ]);
    assert.deepEqual(races.map((r) => r.status).sort(), [201, 409]);
    assert.equal(
      (await ok(await call(admin, triggers + "/" + id + "/versions/1")))
        .revision,
      1,
    );
    assert.equal((await ok(await call(admin, triggers))).items.length, 3);
    await reject(await call(other, triggers), 404);
    await reject(await call(other, triggers + "/" + id + "/versions/1"), 404);
    await reject(await call(other, sim, registered()), 404);
    await reject(await call(requester, sim, registered()), 403);
    await reject(await call(weak, sim, registered()), 403);
    await reject(
      await call(admin, sim, registered(), { "x-context-binding": "wrong" }),
      409,
      "STALE_CONTEXT",
    );
    await reject(
      await call(admin, sim, registered(), {
        origin: "https://invalid.example",
      }),
      403,
    );
    const ui = await call(admin, "/auth/workflows/" + workflow + "/triggers");
    assert.equal(ui.status, 200);
    assert.match(await ui.text(), /Simular sin ejecutar/);
    const formRegister = await fetch(
      origin + "/auth/workflows/" + workflow + "/triggers/" + id + "/register",
      {
        method: "POST",
        headers: {
          cookie: "aul-session=" + admin,
          origin,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          context_binding: hash(admin),
          expected_revision: "2",
          workflow_revision: "3",
          kind: "record_changed",
          selector: "eligible",
        }),
        redirect: "manual",
      },
    );
    assert.equal(formRegister.status, 303, await formRegister.clone().text());
    assert.equal(
      (await ok(await call(admin, triggers + "/" + id + "/versions/3")))
        .revision,
      3,
    );
    const guard = await pool.connect();
    try {
      await guard.query("BEGIN");
      await guard.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      await assert.rejects(
        guard.query(
          `INSERT INTO aulentis.workflow_trigger_versions(institution_id,workflow_id,trigger_id,revision,workflow_revision,kind,definition,actor_subject,session_hash,membership_revision)
        SELECT institution_id,workflow_id,$2,1,workflow_revision,'record_changed',$3,actor_subject,session_hash,membership_revision FROM aulentis.workflow_trigger_versions WHERE workflow_id=$1 AND trigger_id=$4 AND revision=1`,
          [
            workflow,
            randomUUID(),
            trigger("record_changed", { field: "unknown" }),
            id,
          ],
        ),
        { code: "23514" },
      );
      await guard.query("ROLLBACK");
    } finally {
      guard.release();
    }
    // Owner-only observational probe, outside the application, asserts no operational writes.
    const observer = createPool(process.env.TEST_DATABASE_URL);
    const counts = async () => {
      const tables = [
        "workflow_versions",
        "workflow_trigger_versions",
        "workflow_runs",
        "workflow_tasks",
        "workflow_decisions",
        "workflow_run_transitions",
        "workflow_action_jobs",
        "workflow_action_effects",
        "workflow_action_events",
        "workflow_sla_policies",
        "workflow_task_deadlines",
        "workflow_task_delegations",
        "workflow_delegation_revocations",
        "workflow_task_expirations",
        "studio_record_revisions",
        "outbox",
        "security_events",
      ];
      const values = await Promise.all(
        tables.map((t) =>
          observer.query("SELECT count(*)::int AS n FROM aulentis." + t),
        ),
      );
      return values.map((v) => v.rows[0].n);
    };
    try {
      const division = structuredClone(draft);
      division.nodes[1].config.source = "1 / $denominator > 0";
      await ok(
        await call(admin, base + "/draft", {
          expectedRevision: 3,
          draft: division,
        }),
        201,
      );
      const before = await counts();
      const wait = await ok(await call(admin, sim, registered()));
      assert.equal(wait.status, "awaiting_decision");
      assert.equal(wait.triggerRevision, 1);
      const approved = await ok(
        await call(
          admin,
          sim,
          registered({ decisions: { aprobacion: "approve" } }),
        ),
      );
      assert.equal(approved.status, "completed");
      assert.equal(approved.effectsApplied, false);
      assert.equal(
        approved.steps.find((s) => s.type === "action").action,
        "notification_requested",
      );
      const declined = await ok(
        await call(
          admin,
          sim,
          registered({ decisions: { aprobacion: "reject" } }),
        ),
      );
      assert.equal(declined.steps.at(-1).nodeId, "rechazo");
      const no = await ok(
        await call(
          admin,
          sim,
          registered({ event: { kind: "api_event", name: "demo.received" } }),
        ),
      );
      assert.equal(no.status, "not_triggered");
      assert.deepEqual(no.steps, []);
      for (const [triggerId, event] of [
        [dateId, { kind: "scheduled_date", date: "2026-12-13" }],
        [apiId, { kind: "api_event", name: "demo.received" }],
      ])
        assert.equal(
          (await ok(await call(admin, sim, registered({ triggerId, event }))))
            .status,
          "awaiting_decision",
        );
      const error = await ok(
        await call(admin, sim, candidate(4, { values: { denominator: 0 } })),
      );
      assert.equal(error.status, "condition_error");
      assert.equal(error.error.nodeId, "condicion");
      const form = await fetch(
        origin + "/auth/workflows/" + workflow + "/simulate",
        {
          method: "POST",
          headers: {
            cookie: "aul-session=" + admin,
            origin,
            "content-type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            context_binding: hash(admin),
            source: "registered",
            trigger_id: id,
            trigger_revision: "1",
            event: JSON.stringify(event),
            values: JSON.stringify({ eligible: true }),
            decisions: JSON.stringify({ aprobacion: "approve" }),
          }),
        },
      );
      assert.equal(form.status, 200, await form.clone().text());
      assert.match(await form.text(), /Sin efectos reales/);
      assert.deepEqual(await counts(), before);
    } finally {
      await observer.end();
    }
    await ok(
      await call(admin, studio + "/draft", {
        expectedRevision: 2,
        draft: { ...entityDraft, name: "Schema cambiado" },
      }),
    );
    await ok(await call(admin, studio + "/publish", { expectedRevision: 3 }));
    await reject(await call(admin, sim, registered()), 409, "STALE_SCHEMA");
    await reject(await register(id, changed, 3), 409, "STALE_SCHEMA");
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      assert.equal(
        (
          await c.query(
            "SELECT revision FROM aulentis.workflow_trigger_versions WHERE workflow_id=$1",
            [workflow],
          )
        ).rowCount,
        0,
      );
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      assert.equal(
        (
          await c.query(
            "SELECT revision FROM aulentis.workflow_trigger_versions WHERE workflow_id=$1",
            [workflow],
          )
        ).rowCount,
        5,
      );
      await assert.rejects(
        c.query(
          "UPDATE aulentis.workflow_trigger_versions SET revision=30 WHERE workflow_id=$1",
          [workflow],
        ),
        { code: "42501" },
      );
      await c.query("ROLLBACK");
    } finally {
      c.release();
    }
  } finally {
    server.close();
    await once(server, "close");
    await pool.end();
  }
});
