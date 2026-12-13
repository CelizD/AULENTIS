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
test("AT-F07.04 atomic commit, rollback on injected failure, idempotency, cancel and isolation", async () => {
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
  const json = (token, path, data) =>
    call(token, path, JSON.stringify(data), {
      "content-type": "application/json",
    });
  const entity = randomUUID(),
    target = randomUUID(),
    local = randomUUID(),
    record = randomUUID();
  const studio = (id) => "/api/v1/studio/entities/" + id;
  const field = {
    key: "code",
    label: "Code",
    type: "text",
    required: true,
    maxLength: 20,
  };
  const publish = async (token, id, fields) => {
    const draft = {
      contractVersion: 1,
      entityId: id,
      name: "Synthetic staging",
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
  const csv =
    "Code,Date,Parent\nnew,03/04/2026," +
    local +
    "\nexisting,03/04/2026," +
    local;
  const upload = (token, path, body = csv, headers = {}) =>
    call(token, path, body, {
      "content-type": "text/csv",
      "x-file-name": "confirm.csv",
      "x-context-binding": hash(token),
      ...headers,
    });
  const finalize = (
    token,
    batch,
    operation = "commit",
    key = batch.id,
    sha = batch.stage_hash,
  ) =>
    call(
      token,
      "/api/v1/import-stages/" + batch.id + "/" + operation,
      JSON.stringify({ idempotencyKey: key, stageHash: sha }),
      { "content-type": "application/json", "x-context-binding": hash(token) },
    );
  try {
    const admin = await login(A, "admin-synthetic-a"),
      other = await login(B, "admin-synthetic-b"),
      requester = await login(A, "requester-synthetic-a"),
      weak = await login(A, "admin-synthetic-a", false);
    await publish(admin, target, [field]);
    assert.equal(
      (
        await json(admin, studio(target) + "/records/" + local + "/save", {
          expectedRevision: 0,
          values: { code: "local" },
        })
      ).status,
      200,
    );
    await publish(admin, entity, [
      field,
      { key: "date", label: "Date", type: "date", required: true },
      {
        key: "parent",
        label: "Parent",
        type: "relation",
        required: true,
        targetEntityId: target,
      },
    ]);
    assert.equal(
      (
        await json(admin, studio(entity) + "/records/" + record + "/save", {
          expectedRevision: 0,
          values: { code: "existing", date: "2026-01-01", parent: local },
        })
      ).status,
      200,
    );
    const receipt = await (await upload(admin, "/api/v1/imports")).json(),
      path = "/api/v1/imports/" + receipt.id;
    const mapping = {
      sheet: 1,
      header: 1,
      entity,
      schemaRevision: 2,
      expectedVersion: 0,
      columns: [
        { column: 1, field: "code", mode: "text" },
        { column: 2, field: "date", mode: "date-dmy" },
        { column: 3, field: "parent", mode: "text" },
      ],
    };
    assert.equal(
      (
        await upload(admin, path + "/mapping", csv, {
          "x-import-mapping": JSON.stringify(mapping),
        })
      ).status,
      200,
    );
    const batch = async (strategy = "update") => {
      const r = await upload(admin, path + "/stage", csv, {
        "x-stage-options": JSON.stringify({
          mappingVersion: 1,
          naturalKeys: ["code"],
          strategy,
        }),
      });
      assert.equal(r.status, 200);
      return r.json();
    };
    const rejected = await batch("reject");
    assert.equal((await finalize(admin, rejected)).status, 409);
    const cancelled = await batch();
    assert.equal((await finalize(admin, cancelled, "cancel")).status, 200);
    assert.equal((await finalize(admin, cancelled, "cancel")).status, 200);
    assert.equal((await finalize(admin, cancelled)).status, 409);
    const stale = await batch();
    assert.equal(
      (
        await json(admin, studio(entity) + "/records/" + record + "/save", {
          expectedRevision: 1,
          values: { code: "existing", date: "2026-01-02", parent: local },
        })
      ).status,
      200,
    );
    assert.equal((await finalize(admin, stale)).status, 409);
    const good = await batch();
    assert.equal((await finalize(other, good)).status, 404);
    assert.equal((await finalize(requester, good)).status, 403);
    assert.equal((await finalize(weak, good)).status, 403);
    assert.equal(
      (await finalize(admin, good, "commit", good.id, "a".repeat(64))).status,
      409,
    );
    assert.equal(
      (await finalize(admin, good, "commit", cancelled.id)).status,
      409,
    );
    // Inject a failure on the second link in the disposable CI DB, after both record writes.
    const privileged = createPool(process.env.TEST_DATABASE_URL);
    try {
      await privileged.query(
        "CREATE FUNCTION aulentis.test_import_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.source_row=3 THEN RAISE EXCEPTION 'synthetic second-row failure'; END IF; RETURN NEW; END $$",
      );
      await privileged.query(
        "CREATE TRIGGER test_import_failure BEFORE INSERT ON aulentis.import_record_links FOR EACH ROW EXECUTE FUNCTION aulentis.test_import_failure()",
      );
      assert.equal((await finalize(admin, good)).status, 503);
      assert.equal(
        (await call(admin, "/api/v1/import-stages/" + good.id + "/result"))
          .status,
        404,
      );
      const count = (
        await privileged.query(
          "SELECT count(*)::int n FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2",
          [A, entity],
        )
      ).rows[0].n;
      assert.equal(count, 2);
    } finally {
      await privileged.query(
        "DROP TRIGGER IF EXISTS test_import_failure ON aulentis.import_record_links",
      );
      await privileged.query(
        "DROP FUNCTION IF EXISTS aulentis.test_import_failure()",
      );
      await privileged.end();
    }
    const attempts = await Promise.all([
      finalize(admin, good),
      finalize(admin, good),
    ]);
    assert.deepEqual(
      attempts.map((r) => r.status),
      [200, 200],
    );
    const [first, second] = await Promise.all(attempts.map((r) => r.json()));
    assert.deepEqual(first, second);
    assert.equal(first.row_count, 2);
    assert.equal(
      (await finalize(admin, good, "commit", randomUUID())).status,
      409,
    );
    assert.equal(
      (await call(other, "/api/v1/import-stages/" + good.id + "/result"))
        .status,
      404,
    );
    const outdated = await batch();
    assert.equal(
      (
        await upload(admin, path + "/mapping", csv, {
          "x-import-mapping": JSON.stringify({
            ...mapping,
            expectedVersion: 1,
          }),
        })
      ).status,
      200,
    );
    assert.equal((await finalize(admin, outdated)).status, 409);
    const expiredPool = createPool(process.env.TEST_DATABASE_URL);
    try {
      await expiredPool.query(
        "UPDATE aulentis.import_stages SET expires_at=now()-interval '1 second' WHERE institution_id=$1 AND id=$2",
        [A, good.id],
      );
      await expiredPool.query(
        "DELETE FROM aulentis.import_stages WHERE institution_id=$1 AND id=$2",
        [A, good.id],
      );
      assert.equal((await finalize(admin, good)).status, 200);
    } finally {
      await expiredPool.end();
    }
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      assert.equal(
        (
          await c.query(
            "SELECT count(*)::int n FROM aulentis.studio_record_revisions WHERE entity_id=$1",
            [entity],
          )
        ).rows[0].n,
        4,
      );
      assert.equal(
        (
          await c.query(
            "SELECT count(*)::int n FROM aulentis.import_record_links WHERE stage_id=$1",
            [good.id],
          )
        ).rows[0].n,
        2,
      );
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      assert.equal(
        (
          await c.query(
            "SELECT * FROM aulentis.import_outcomes WHERE stage_id=$1",
            [good.id],
          )
        ).rowCount,
        0,
      );
      assert.equal(
        (
          await c.query(
            "SELECT * FROM aulentis.import_record_links WHERE stage_id=$1",
            [good.id],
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
