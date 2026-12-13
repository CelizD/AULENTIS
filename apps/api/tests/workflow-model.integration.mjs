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
import { workflowScriptHash } from "../workflow-ui.mjs";
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
test("AT-F09.01: persistent workflow editor, invalid graph rejected, revision races, pinned schema, permissions and RLS", async () => {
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
    const save = (expectedRevision, d = draft, token = admin, extra = {}) =>
      call(token, base + "/draft", { expectedRevision, draft: d }, extra);
    const publish = (expectedRevision, token = admin) =>
      call(token, base + "/publish", { expectedRevision });
    await reject(await save(0, draft, requester), 403);
    await reject(await save(0, draft, weak), 403);
    await reject(await save(0, draft, other), 404);
    await reject(
      await save(0, draft, admin, { "x-context-binding": "wrong" }),
      409,
      "STALE_CONTEXT",
    );
    await reject(
      await save(0, draft, admin, { origin: "https://invalid.example" }),
      403,
    );
    const orphan = structuredClone(draft);
    orphan.nodes.push({
      id: "orphan",
      type: "end",
      label: "Huérfano",
      config: {},
    });
    const first = await ok(await save(0, orphan), 201);
    assert.equal(first.state, "draft");
    assert.equal(first.revision, 1);
    await reject(await publish(1), 400, "WORKFLOW_ORPHAN");
    const d1 = await ok(await call(admin, base));
    assert.equal(d1.history.length, 1);
    assert.equal(d1.validation.valid, false);
    const cycle = structuredClone(draft);
    cycle.edges.find((e) => e.from === "accion").to = "aprobacion";
    await ok(await save(1, cycle), 201);
    await reject(await publish(2), 400, "WORKFLOW_CYCLE");
    const missing = structuredClone(draft);
    missing.edges = missing.edges.filter((e) => e.route !== "reject");
    await ok(await save(2, missing), 201);
    await reject(await publish(3), 400, "WORKFLOW_MISSING_ROUTE");
    const badCondition = structuredClone(draft);
    badCondition.nodes[1].config.source = "$other";
    await ok(await save(3, badCondition), 201);
    await reject(await publish(4), 400, "WORKFLOW_CONDITION_INVALID");
    const saved = await ok(await save(4), 201);
    assert.equal(saved.revision, 5);
    await reject(await save(4), 409, "STALE_WORKFLOW");
    const valid = await ok(await call(admin, base));
    assert.equal(valid.validation.valid, true);
    const page = await call(admin, "/auth/workflows/" + workflow);
    assert.equal(page.status, 200);
    assert.ok(
      page.headers.get("content-security-policy").includes(workflowScriptHash),
    );
    const html = await page.text();
    assert.ok(html.includes("Editor de flujo"));
    assert.ok(html.includes("workflow-diagram"));
    assert.ok(html.includes("Publicar definición guardada"));
    assert.ok(html.includes("Solicitud &lt;sintética&gt;"));
    assert.ok(!html.includes("Solicitud <sintética>"));
    const listing = await call(admin, "/auth/workflows");
    assert.ok((await listing.text()).includes("Crear flujo"));
    const create = await call(admin, "/auth/workflows/new?entity=" + entity);
    assert.equal(create.status, 200);
    assert.ok((await create.text()).includes("workflow-node-form"));
    const races = await Promise.all([publish(5), publish(5)]);
    assert.deepEqual(races.map((r) => r.status).sort(), [201, 409]);
    const published = await races.find((r) => r.status === 201).json();
    assert.equal(published.revision, 6);
    assert.equal(published.state, "published");
    assert.deepEqual(published.snapshot, saved.snapshot);
    const old = await ok(await call(admin, base + "/versions/1"));
    assert.equal(old.state, "draft");
    assert.equal(old.snapshot.nodes.at(-1).id, "orphan");
    await reject(await call(other, base), 404);
    await reject(await call(other, base + "/versions/6"), 404);
    await reject(await publish(6, other), 404);
    assert.equal(
      (await ok(await call(other, "/api/v1/workflows"))).items.some(
        (v) => v.workflow_id === workflow,
      ),
      false,
    );
    assert.equal(
      (await ok(await call(admin, "/api/v1/workflows"))).items.find(
        (v) => v.workflow_id === workflow,
      ).state,
      "published",
    );
    // New draft cannot alter the previously published snapshot; schema revision drift blocks publication.
    const renamed = { ...draft, name: "Revisión posterior" };
    await ok(await save(6, renamed), 201);
    await ok(
      await call(admin, studio + "/draft", {
        expectedRevision: 2,
        draft: { ...entityDraft, name: "Esquema cambiado" },
      }),
    );
    await ok(await call(admin, studio + "/publish", { expectedRevision: 3 }));
    await reject(await publish(7), 409, "STALE_WORKFLOW");
    assert.equal(
      (await ok(await call(admin, base))).validation.code,
      "STALE_SCHEMA",
    );
    assert.deepEqual(
      (await ok(await call(admin, base + "/versions/6"))).snapshot,
      published.snapshot,
    );
    await ok(await save(7, { ...renamed, schemaRevision: 4 }), 201);
    await ok(await publish(8), 201);
    // DB boundaries: no cross-tenant reads or history mutation by runtime.
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      assert.equal(
        (
          await c.query(
            "SELECT revision FROM aulentis.workflow_versions WHERE workflow_id=$1",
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
            "SELECT revision FROM aulentis.workflow_versions WHERE workflow_id=$1",
            [workflow],
          )
        ).rowCount,
        9,
      );
      const audit = await c.query(
        "SELECT action,count(*)::int AS n FROM aulentis.security_events WHERE institution_id=$1 AND action IN ('workflow.draft_saved','workflow.published') GROUP BY action",
        [A],
      );
      assert.ok(
        audit.rows.some((r) => r.action === "workflow.published" && r.n >= 2),
      );
      await assert.rejects(
        c.query(
          "UPDATE aulentis.workflow_versions SET snapshot='{}' WHERE workflow_id=$1",
          [workflow],
        ),
        { code: "42501" },
      );
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      await assert.rejects(
        c.query("DELETE FROM aulentis.workflow_versions WHERE workflow_id=$1", [
          workflow,
        ]),
        { code: "42501" },
      );
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      // SQL guard rejects direct publication without a preceding draft even with an active actor.
      await assert.rejects(
        c.query(
          `INSERT INTO aulentis.workflow_versions(institution_id,workflow_id,revision,entity_id,schema_revision,state,snapshot,actor_subject,session_hash,membership_revision)
        SELECT institution_id,workflow_id,revision+1,entity_id,schema_revision,state,snapshot,actor_subject,session_hash,membership_revision
        FROM aulentis.workflow_versions WHERE workflow_id=$1 AND revision=9`,
          [workflow],
        ),
        { code: "23514" },
      );
      await c.query("ROLLBACK");
    } finally {
      await c.query("ROLLBACK").catch(() => {});
      c.release();
    }
    // Non-synthetic server cannot expose even the workflow landing page.
    handler = securityHandler(
      {
        issuer: "https://idp.invalid.example/realm",
        origin: "https://app.invalid.example",
        clientId: "aulentis-test",
        synthetic: false,
      },
      store,
    );
    await reject(await call(admin, "/api/v1/workflows"), 404);
    await reject(await call(admin, "/auth/workflows"), 404);
  } finally {
    await new Promise((r) => server.close(r));
    await pool.end();
  }
});
