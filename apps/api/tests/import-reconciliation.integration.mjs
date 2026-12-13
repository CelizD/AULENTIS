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
test("AT-F07.05 source/destination money reconciliation, atomic compensations, history, isolation and unsafe rollback", async () => {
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
  const call = (token, path, body, headers = {}) =>
    fetch(origin + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { cookie: "aul-session=" + token, origin, ...headers },
      body,
    });
  const json = (token, path, body, headers = {}) =>
    call(token, path, JSON.stringify(body), {
      "content-type": "application/json",
      "x-context-binding": hash(token),
      ...headers,
    });
  const studio = (id) => "/api/v1/studio/entities/" + id;
  const stagePath = (batch, action) =>
    "/api/v1/import-stages/" + batch.id + "/" + action;
  const finalize = (
    token,
    batch,
    action = "commit",
    key = batch.id,
    stageHash = batch.stage_hash,
    headers = {},
  ) =>
    json(
      token,
      stagePath(batch, action),
      { idempotencyKey: key, stageHash },
      headers,
    );
  const code = {
    key: "code",
    label: "Code",
    type: "text",
    required: true,
    maxLength: 20,
  };
  const entity = randomUUID(),
    relationEntity = randomUUID(),
    existing = randomUUID(),
    dependent = randomUUID();
  const values = (code, amountMinor) => ({
    code,
    amount: { amountMinor, currency: "MXN" },
  });
  const publish = async (token, id, fields) => {
    const draft = {
      contractVersion: 1,
      entityId: id,
      name: "Synthetic reconciliation",
      sections: [
        {
          key: "general",
          label: "General",
          fields: fields.map((field) => ({ field })),
        },
      ],
    };
    assert.equal(
      (await json(token, studio(id) + "/draft", { expectedRevision: 0, draft }))
        .status,
      200,
    );
    assert.equal(
      (await json(token, studio(id) + "/publish", { expectedRevision: 1 }))
        .status,
      200,
    );
  };
  const save = (token, id, record, revision, values) =>
    json(token, studio(id) + "/records/" + record + "/save", {
      expectedRevision: revision,
      values,
    });
  const read = (token, id, record) =>
    call(token, studio(id) + "/records/" + record);
  const upload = (token, path, csv, headers = {}) =>
    call(token, path, csv, {
      "content-type": "text/csv",
      "x-file-name": "reconcile.csv",
      "x-context-binding": hash(token),
      ...headers,
    });
  const batch = async (token, csv) => {
    let r = await upload(token, "/api/v1/imports", csv);
    assert.equal(r.status, 200);
    const receipt = await r.json(),
      path = "/api/v1/imports/" + receipt.id;
    r = await upload(token, path + "/mapping", csv, {
      "x-import-mapping": JSON.stringify({
        sheet: 1,
        header: 1,
        entity,
        schemaRevision: 2,
        expectedVersion: 0,
        columns: [
          { column: 1, field: "code", mode: "text" },
          { column: 2, field: "amount", mode: "decimal-dot" },
        ],
      }),
    });
    assert.equal(r.status, 200);
    r = await upload(token, path + "/stage", csv, {
      "x-stage-options": JSON.stringify({
        mappingVersion: 1,
        naturalKeys: ["code"],
        strategy: "update",
      }),
    });
    assert.equal(r.status, 200);
    return r.json();
  };
  try {
    const admin = await login(A, "admin-synthetic-a"),
      other = await login(B, "admin-synthetic-b"),
      requester = await login(A, "requester-synthetic-a"),
      weak = await login(A, "admin-synthetic-a", false);
    await publish(admin, entity, [
      code,
      {
        key: "amount",
        label: "Amount",
        required: true,
        type: "money",
        currency: "MXN",
      },
    ]);
    assert.equal(
      (await save(admin, entity, existing, 0, values("existing", 101))).status,
      200,
    );
    const first = await batch(
      admin,
      "Code,Amount\nnew,12.34\nexisting,0.02\n,",
    );
    assert.equal((await finalize(admin, first)).status, 200);
    let response = await call(admin, stagePath(first, "report"));
    assert.equal(response.status, 200);
    const report = await response.json();
    assert.equal(report.reconciliation, "matched");
    assert.deepEqual(report.counts, {
      source: 2,
      skipped: 1,
      errors: 0,
      linked: 2,
      inserted: 1,
      updated: 1,
      changedSinceCommit: 0,
    });
    assert.deepEqual(report.money.source, report.money.committed);
    assert.equal(report.money.source[0].amountMinor, "1236");
    assert.equal(report.money.previous[0].amountMinor, "101");
    assert.equal(report.money.adjustment[0].amountMinor, "1135");
    assert.equal(report.rollbackCandidate, true);
    assert.equal(report.links[0].row, 2);
    assert.equal(report.links[1].record_id, existing);
    const inserted = report.links[0].record_id;
    assert.equal((await call(other, stagePath(first, "report"))).status, 404);
    assert.equal((await call(weak, stagePath(first, "report"))).status, 403);
    assert.equal((await finalize(requester, first, "rollback")).status, 403);
    assert.equal((await finalize(other, first, "rollback")).status, 404);
    assert.equal((await finalize(weak, first, "rollback")).status, 403);
    assert.equal(
      (await finalize(admin, first, "rollback", first.id, "a".repeat(64)))
        .status,
      409,
    );
    assert.equal(
      (
        await finalize(admin, first, "rollback", first.id, first.stage_hash, {
          "x-context-binding": "bad",
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await finalize(admin, first, "rollback", first.id, first.stage_hash, {
          origin: "https://example.invalid",
        })
      ).status,
      403,
    );
    await publish(admin, relationEntity, [
      code,
      {
        key: "parent",
        label: "Parent",
        type: "relation",
        required: true,
        targetEntityId: entity,
      },
    ]);
    assert.equal(
      (
        await save(admin, relationEntity, dependent, 0, {
          code: "dependent",
          parent: inserted,
        })
      ).status,
      200,
    );
    // Restoration of the update precedes deletion of the insert; inbound relation must
    // rollback that earlier compensation and the journal, not partially modify Studio.
    assert.equal((await finalize(admin, first, "rollback")).status, 409);
    let record = await (await read(admin, entity, existing)).json();
    assert.equal(record.current.revision, 2);
    assert.deepEqual(record.current.values_json, values("existing", 2));
    assert.equal(
      (
        await json(
          admin,
          studio(relationEntity) + "/records/" + dependent + "/delete",
          { expectedRevision: 1 },
        )
      ).status,
      200,
    );
    // Source summary and rollback must survive stage retention.
    const privileged = createPool(process.env.TEST_DATABASE_URL);
    try {
      await privileged.query(
        "UPDATE aulentis.import_stages SET expires_at=now()-interval '1 second' WHERE institution_id=$1 AND id=$2",
        [A, first.id],
      );
      await privileged.query(
        "DELETE FROM aulentis.import_stages WHERE institution_id=$1 AND id=$2",
        [A, first.id],
      );
    } finally {
      await privileged.end();
    }
    const reverse = await Promise.all([
      finalize(admin, first, "rollback"),
      finalize(admin, first, "rollback"),
    ]);
    assert.deepEqual(
      reverse.map((r) => r.status),
      [200, 200],
    );
    const [r1, r2] = await Promise.all(reverse.map((r) => r.json()));
    assert.deepEqual(r1, r2);
    assert.equal(r1.row_count, 2);
    assert.equal(
      (await finalize(admin, first, "rollback", randomUUID())).status,
      409,
    );
    record = await (await read(admin, entity, existing)).json();
    assert.equal(record.current.revision, 3);
    assert.deepEqual(record.current.values_json, values("existing", 101));
    assert.equal(
      (await (await read(admin, entity, inserted)).json()).current.deleted,
      true,
    );
    const after = await (await call(admin, stagePath(first, "report"))).json();
    assert.equal(after.state, "reversed");
    assert.equal(after.reconciliation, "matched");
    assert.equal(after.rollbackCandidate, false);
    assert.equal(after.links[0].reversal_revision, 2);
    const history = await (await call(admin, "/api/v1/import-batches")).json();
    assert.ok(
      history.items.some(
        (r) => r.stage_id === first.id && r.state === "reversed",
      ),
    );
    const foreign = await (await call(other, "/api/v1/import-batches")).json();
    assert.ok(!foreign.items.some((r) => r.stage_id === first.id));
    assert.equal((await call(requester, "/api/v1/import-batches")).status, 403);
    assert.equal(history.items[0].stage_id, first.id);
    assert.equal(
      (await call(other, "/api/v1/import-batches?after=" + first.id)).status,
      404,
    );
    assert.equal(
      (await call(admin, "/api/v1/import-batches?after=invalid")).status,
      400,
    );
    const second = await batch(admin, "Code,Amount\nnew2,2.00\nexisting,3.00");
    assert.equal((await finalize(admin, second)).status, 200);
    const incomplete = await pool.connect();
    try {
      await incomplete.query("BEGIN");
      await incomplete.query(
        "SELECT set_config('app.institution_id',$1,true)",
        [A],
      );
      await incomplete.query(
        "INSERT INTO aulentis.import_reversals(institution_id,stage_id,idempotency_key,actor_subject) VALUES($1,$2,$3,$4)",
        [A, second.id, randomUUID(), "admin-synthetic-a"],
      );
      await assert.rejects(
        incomplete.query("COMMIT"),
        (error) => error.code === "23514",
      );
    } finally {
      await incomplete.query("ROLLBACK");
      incomplete.release();
    }
    const pages = await (
      await call(admin, "/api/v1/import-batches?after=" + second.id)
    ).json();
    assert.ok(pages.items.some((item) => item.stage_id === first.id));
    assert.ok(!pages.items.some((item) => item.stage_id === second.id));
    assert.equal(
      (await finalize(admin, second, "rollback", first.id)).status,
      409,
    );
    assert.equal(
      (await save(admin, entity, existing, 4, values("existing", 999))).status,
      200,
    );
    assert.equal((await finalize(admin, second, "rollback")).status, 409);
    const drift = await (await call(admin, stagePath(second, "report"))).json();
    assert.equal(drift.counts.changedSinceCommit, 1);
    assert.equal(drift.rollbackCandidate, false);
    assert.deepEqual(
      (await (await read(admin, entity, existing)).json()).current.values_json,
      values("existing", 999),
    );
    const cancelled = await batch(admin, "Code,Amount\nnot-committed,1.00");
    assert.equal((await finalize(admin, cancelled, "cancel")).status, 200);
    const cancelReport = await (
      await call(admin, stagePath(cancelled, "report"))
    ).json();
    assert.equal(cancelReport.reconciliation, "not_applicable");
    assert.equal(cancelReport.rollbackCandidate, false);
    assert.equal((await finalize(admin, cancelled, "rollback")).status, 409);
    // Simulate the absence of a source summary for a pre-021 synthetic outcome.
    const legacy = await batch(admin, "Code,Amount\nlegacy,3.14");
    assert.equal((await finalize(admin, legacy)).status, 200);
    const adminFixture = createPool(process.env.TEST_DATABASE_URL);
    try {
      await adminFixture.query(
        "DELETE FROM aulentis.import_reconciliations WHERE institution_id=$1 AND stage_id=$2",
        [A, legacy.id],
      );
    } finally {
      await adminFixture.end();
    }
    const legacyReport = await (
      await call(admin, stagePath(legacy, "report"))
    ).json();
    assert.equal(legacyReport.reconciliation, "legacy_source_unavailable");
    assert.equal(legacyReport.money.source, null);
    assert.equal(legacyReport.counts.source, null);
    assert.equal((await finalize(admin, legacy, "rollback")).status, 200);
    // Runtime must not mutate journals, fabricate partial compensation or see another tenant.
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      await assert.rejects(
        c.query(
          "UPDATE aulentis.import_reversals SET idempotency_key=$1 WHERE stage_id=$2",
          [randomUUID(), first.id],
        ),
      );
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      assert.equal(
        (
          await c.query(
            "SELECT * FROM aulentis.import_reconciliations WHERE stage_id=$1",
            [first.id],
          )
        ).rowCount,
        0,
      );
      assert.equal(
        (
          await c.query(
            "SELECT * FROM aulentis.import_reversals WHERE stage_id=$1",
            [first.id],
          )
        ).rowCount,
        0,
      );
      await c.query("ROLLBACK");
    } finally {
      c.release();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
