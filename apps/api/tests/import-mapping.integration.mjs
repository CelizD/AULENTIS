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
test("AT-F07.02 mapping revisions, exact reupload, permissions and no Studio record mutations", async () => {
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
  const csv = 'Date,Amount\n03/04/2026,"12,34"';
  const bytes = (token, path, body = csv, headers = {}) =>
    call(token, path, body, {
      "content-type": "text/csv",
      "x-file-name": "mapping.csv",
      "x-context-binding": hash(token),
      ...headers,
    });
  const entity = randomUUID();
  const draft = {
    contractVersion: 1,
    entityId: entity,
    name: "Synthetic mapping",
    sections: [
      {
        key: "general",
        label: "General",
        fields: [
          {
            field: { key: "date", label: "Date", type: "date", required: true },
          },
          {
            field: {
              key: "amount",
              label: "Amount",
              type: "decimal",
              required: true,
              precision: 10,
              scale: 2,
            },
          },
        ],
      },
    ],
  };
  try {
    const admin = await login(A, "admin-synthetic-a"),
      other = await login(B, "admin-synthetic-b"),
      requester = await login(A, "requester-synthetic-a"),
      weak = await login(A, "admin-synthetic-a", false);
    const studio = "/api/v1/studio/entities/" + entity;
    assert.equal(
      (
        await call(
          admin,
          studio + "/draft",
          JSON.stringify({ expectedRevision: 0, draft }),
          { "content-type": "application/json" },
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await call(
          admin,
          studio + "/publish",
          JSON.stringify({ expectedRevision: 1 }),
          { "content-type": "application/json" },
        )
      ).status,
      200,
    );
    const page = await call(admin, "/auth/imports");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Seleccionar campos/);
    assert.match(
      page.headers.get("content-security-policy"),
      /script-src 'sha256-/,
    );
    assert.equal((await call(requester, "/auth/imports")).status, 403);
    const receipt = await (await bytes(admin, "/api/v1/imports")).json();
    const path = "/api/v1/imports/" + receipt.id;
    const initial = await bytes(admin, path + "/analysis");
    assert.equal(initial.status, 200);
    assert.equal(
      (await initial.json()).columns[0].types[0],
      "date-order-required",
    );
    assert.equal((await bytes(other, path + "/analysis")).status, 404);
    assert.equal((await bytes(requester, path + "/analysis")).status, 403);
    assert.equal((await bytes(weak, path + "/analysis")).status, 403);
    assert.equal(
      (await bytes(admin, path + "/analysis", csv + "\n")).status,
      409,
    );
    assert.equal(
      (
        await bytes(admin, path + "/analysis", csv, {
          "x-context-binding": "forged",
        })
      ).status,
      409,
    );
    const mapping = {
      sheet: 1,
      header: 1,
      entity,
      schemaRevision: 2,
      expectedVersion: 0,
      columns: [
        { column: 1, field: "date", mode: "date-dmy" },
        { column: 2, field: "amount", mode: "decimal-comma" },
      ],
    };
    const mapped = (token, action, config = mapping) =>
      bytes(token, path + "/" + action, csv, {
        "x-import-mapping": JSON.stringify(config),
      });
    const preview = await mapped(admin, "preview");
    assert.equal(preview.status, 200);
    assert.deepEqual(
      (await preview.json()).preview[0].values.map((v) => v.converted),
      ["2026-04-03", "12.34"],
    );
    assert.equal(
      (await (await call(admin, path + "/mapping")).json()).version,
      0,
    );
    assert.equal(
      (await mapped(admin, "mapping", { ...mapping, entity: randomUUID() }))
        .status,
      404,
    );
    assert.equal(
      (await mapped(admin, "mapping", { ...mapping, schemaRevision: 1 }))
        .status,
      409,
    );
    assert.equal(
      (
        await mapped(admin, "mapping", {
          ...mapping,
          columns: [{ column: 1, field: "date", mode: "text" }],
        })
      ).status,
      400,
    );
    const saved = await mapped(admin, "mapping");
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).saved.version, 1);
    assert.equal((await mapped(admin, "mapping")).status, 409);
    assert.equal(
      (await mapped(admin, "mapping", { ...mapping, expectedVersion: 1 }))
        .status,
      200,
    );
    const history = await (await call(admin, path + "/mapping")).json();
    assert.equal(history.version, 2);
    assert.equal(history.items.length, 2);
    assert.ok(!JSON.stringify(history).includes("03/04/2026"));
    assert.equal((await call(other, path + "/mapping")).status, 404);
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      assert.equal(
        (
          await c.query(
            "SELECT count(*)::int AS n FROM aulentis.studio_record_revisions WHERE entity_id=$1",
            [entity],
          )
        ).rows[0].n,
        0,
      );
      assert.equal(
        (
          await c.query(
            "SELECT count(*)::int AS n FROM aulentis.import_mappings WHERE receipt_id=$1",
            [receipt.id],
          )
        ).rows[0].n,
        2,
      );
      await assert.rejects(
        c.query("DELETE FROM aulentis.import_mappings WHERE receipt_id=$1", [
          receipt.id,
        ]),
        (e) => e.code === "42501",
      );
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      assert.equal(
        (
          await c.query(
            "SELECT * FROM aulentis.import_mappings WHERE receipt_id=$1",
            [receipt.id],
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
