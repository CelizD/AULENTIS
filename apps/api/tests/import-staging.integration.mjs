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
test("AT-F07.03 HTTP and SQL: bounded staging, cell diagnostics, duplicates, relation isolation and zero destination writes", async () => {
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
    foreign = randomUUID(),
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
    "Code,Date,Parent\nexisting,03/04/2026," +
    local +
    "\ngood,03/04/2026," +
    local +
    "\nbad,31/02/2026," +
    local +
    "\nforeign,03/04/2026," +
    foreign +
    "\ndup,03/04/2026," +
    local +
    "\ndup,03/04/2026," +
    local;
  const upload = (token, path, body = csv, headers = {}) =>
    call(token, path, body, {
      "content-type": "text/csv",
      "x-file-name": "stage.csv",
      "x-context-binding": hash(token),
      ...headers,
    });
  try {
    const admin = await login(A, "admin-synthetic-a"),
      other = await login(B, "admin-synthetic-b"),
      requester = await login(A, "requester-synthetic-a"),
      weak = await login(A, "admin-synthetic-a", false);
    await publish(admin, target, [field]);
    await publish(other, target, [field]);
    assert.equal(
      (
        await json(admin, studio(target) + "/records/" + local + "/save", {
          expectedRevision: 0,
          values: { code: "local" },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await json(other, studio(target) + "/records/" + foreign + "/save", {
          expectedRevision: 0,
          values: { code: "foreign" },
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
    const receiptResponse = await upload(admin, "/api/v1/imports");
    assert.equal(receiptResponse.status, 200);
    const receipt = await receiptResponse.json(),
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
    const opts = {
      mappingVersion: 1,
      naturalKeys: ["code"],
      strategy: "reject",
    };
    const stage = (token, options = opts, body = csv, headers = {}) =>
      upload(token, path + "/stage", body, {
        "x-stage-options": JSON.stringify(options),
        ...headers,
      });
    assert.equal((await stage(other)).status, 404);
    assert.equal((await stage(requester)).status, 403);
    assert.equal((await stage(weak)).status, 403);
    assert.equal(
      (await stage(admin, { ...opts, mappingVersion: 2 })).status,
      409,
    );
    assert.equal((await stage(admin, opts, csv + "\n")).status, 409);
    assert.equal(
      (await stage(admin, opts, csv, { "x-context-binding": "forged" })).status,
      409,
    );
    assert.equal(
      (await stage(admin, { ...opts, naturalKeys: ["parent"] })).status,
      400,
    );
    const checked = await stage(admin);
    assert.equal(checked.status, 200);
    const batch = await checked.json();
    assert.deepEqual([batch.total, batch.valid, batch.invalid], [6, 1, 5]);
    assert.ok(
      batch.diagnostics.some(
        (e) =>
          e.sheet === 1 &&
          e.row === 4 &&
          e.column === 2 &&
          e.code === "FORMAT_MISMATCH",
      ),
    );
    assert.ok(
      batch.diagnostics.some(
        (e) =>
          e.row === 5 && e.column === 3 && e.code === "REFERENCE_NOT_VISIBLE",
      ),
    );
    const read = "/api/v1/import-stages/" + batch.id;
    assert.equal((await call(other, read)).status, 404);
    assert.equal((await call(requester, read + "/errors")).status, 403);
    assert.equal((await call(other, read + "/errors")).status, 404);
    const report = await call(admin, read + "/errors");
    assert.equal(report.status, 200);
    assert.match(report.headers.get("content-disposition"), /attachment/);
    const content = await report.text();
    assert.match(content, /1,4,2,date,FORMAT_MISMATCH/);
    assert.ok(!content.includes(foreign));
    assert.ok(!content.includes("existing"));
    const update = await stage(admin, { ...opts, strategy: "update" });
    assert.equal(update.status, 200);
    const updated = await update.json();
    assert.equal(updated.valid, 2);
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      const rows = (
        await c.query(
          "SELECT rows_json FROM aulentis.import_stages WHERE id=$1",
          [updated.id],
        )
      ).rows[0].rows_json;
      assert.deepEqual(rows.find((r) => r.action === "update").target, {
        id: record,
        revision: 1,
      });
      assert.equal(
        (
          await c.query(
            "SELECT count(*)::int AS n FROM aulentis.studio_record_revisions WHERE entity_id=$1",
            [entity],
          )
        ).rows[0].n,
        1,
      );
      assert.equal(
        (
          await c.query("DELETE FROM aulentis.import_stages WHERE id=$1", [
            updated.id,
          ])
        ).rowCount,
        0,
      );
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      assert.equal(
        (
          await c.query("SELECT * FROM aulentis.import_stages WHERE id=$1", [
            updated.id,
          ])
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
