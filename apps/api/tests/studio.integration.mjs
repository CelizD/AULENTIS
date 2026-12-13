import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApi } from "../index.mjs";
import { securityHandler } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import { createSecurityStore } from "@aulentis/database/security/store.mjs";
import { migrate } from "../../../packages/database/migrate.mjs";
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
test("AT-F06.03 authenticated version lifecycle, conflicts, history and isolation", async () => {
  // In the ordered database suite, F10.01 explicitly upgrades populated F09
  // tables from 028 to 029, rather than applying 029 before F09 fixtures exist.
  await migrate(process.env.TEST_DATABASE_URL, {
    through: process.env.TEST_F10_UPGRADE === "1" ? 28 : Infinity,
  });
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
  const id = randomUUID(),
    path = "/api/v1/studio/entities/" + id;
  const call = (session, suffix = "", input) =>
    fetch(origin + path + suffix, {
      method: input ? "POST" : "GET",
      headers: {
        cookie: "aul-session=" + session,
        ...(input ? { origin, "content-type": "application/json" } : {}),
      },
      body: input ? JSON.stringify(input) : undefined,
    });
  const draft = {
    contractVersion: 1,
    entityId: id,
    name: "Synthetic",
    sections: [
      {
        key: "general",
        label: "General",
        fields: [
          {
            field: {
              key: "note",
              label: "Note",
              type: "text",
              required: true,
              maxLength: 20,
            },
          },
        ],
      },
    ],
  };
  try {
    const admin = await login(A, "admin-synthetic-a"),
      other = await login(B, "admin-synthetic-b"),
      weak = await login(A, "admin-synthetic-a", false),
      auditor = await login(A, "auditor-synthetic-a");
    assert.equal(
      (await call(weak, "/draft", { expectedRevision: 0, draft })).status,
      403,
    );
    assert.equal(
      (await call(auditor, "/draft", { expectedRevision: 0, draft })).status,
      403,
    );
    assert.equal(
      (await call(admin, "/publish", { expectedRevision: 0 })).status,
      409,
    );
    const forged = structuredClone(draft);
    forged.sections[0].fields.push({
      field: {
        key: "foreign",
        label: "Foreign",
        type: "relation",
        required: false,
        targetEntityId: randomUUID(),
      },
    });
    assert.equal(
      (await call(admin, "/draft", { expectedRevision: 0, draft: forged }))
        .status,
      400,
    );
    assert.equal(
      (
        await call(admin, "/draft", {
          expectedRevision: 0,
          draft,
          institutionId: B,
        })
      ).status,
      400,
    );
    const race = await Promise.all([
      call(admin, "/draft", { expectedRevision: 0, draft }),
      call(admin, "/draft", { expectedRevision: 0, draft }),
    ]);
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
    assert.equal(
      (await call(admin, "/publish", { expectedRevision: 1 })).status,
      200,
    );
    const published = await (await call(admin, "?revision=2")).json();
    const incompatible = structuredClone(draft);
    incompatible.sections[0].fields[0].field.maxLength = 10;
    assert.equal(
      (
        await call(admin, "/draft", {
          expectedRevision: 2,
          draft: incompatible,
        })
      ).status,
      200,
    );
    assert.equal(
      (await call(admin, "/publish", { expectedRevision: 3 })).status,
      409,
    );
    assert.deepEqual(
      await (await call(admin, "?revision=2")).json(),
      published,
    );
    assert.equal((await call(other)).status, 404);
    assert.equal((await call(other, "?revision=2")).status, 404);
    const revised = structuredClone(draft);
    revised.name = "Revised";
    assert.equal(
      (await call(admin, "/draft", { expectedRevision: 3, draft: revised }))
        .status,
      200,
    );
    assert.equal(
      (await call(admin, "/publish", { expectedRevision: 4 })).status,
      200,
    );
    assert.equal(
      (await call(admin, "/retire", { expectedRevision: 5 })).status,
      200,
    );
    assert.equal(
      (await call(admin, "/draft", { expectedRevision: 6, draft })).status,
      409,
    );
    assert.equal((await (await call(admin)).json()).activePublished, null);
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      assert.equal(
        (
          await c.query(
            "SELECT * FROM aulentis.studio_versions WHERE entity_id=$1",
            [id],
          )
        ).rowCount,
        0,
      );
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      await assert.rejects(
        c.query(
          "UPDATE aulentis.studio_versions SET snapshot='{}' WHERE entity_id=$1",
          [id],
        ),
        (e) => e.code === "42501",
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
