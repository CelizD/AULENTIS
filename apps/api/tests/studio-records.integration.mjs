import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApi } from "../index.mjs";
import { securityHandler } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import { createSecurityStore } from "@aulentis/database/security/store.mjs";
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
const textField = {
  key: "note",
  label: "Note",
  type: "text",
  required: true,
  maxLength: 80,
};
const draft = (id, fields) => ({
  contractVersion: 1,
  entityId: id,
  name: "Synthetic records",
  sections: [
    {
      key: "general",
      label: "General",
      fields: fields.map((field) => ({ field })),
    },
  ],
});
test("AT-F06.04 API/UI CRUD, schema pinning, relations, concurrency and isolation", async () => {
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
  const call = (session, path, input) =>
    fetch(origin + path, {
      method: input ? "POST" : "GET",
      headers: {
        cookie: "aul-session=" + session,
        ...(input ? { origin, "content-type": "application/json" } : {}),
      },
      body: input ? JSON.stringify(input) : undefined,
    });
  const entity = randomUUID(),
    target = randomUUID(),
    rid = randomUUID(),
    tid = randomUUID(),
    foreign = randomUUID();
  const url = (id) => "/api/v1/studio/entities/" + id;
  const records = (id) => url(id) + "/records";
  async function publish(token, id, fields) {
    assert.equal(
      (
        await call(token, url(id) + "/draft", {
          expectedRevision: 0,
          draft: draft(id, fields),
        })
      ).status,
      200,
    );
    assert.equal(
      (await call(token, url(id) + "/publish", { expectedRevision: 1 })).status,
      200,
    );
  }
  try {
    const admin = await login(A, "admin-synthetic-a"),
      other = await login(B, "admin-synthetic-b"),
      weak = await login(A, "admin-synthetic-a", false),
      auditor = await login(A, "auditor-synthetic-a");
    await publish(admin, target, [textField]);
    await publish(other, target, [textField]);
    assert.equal(
      (
        await call(admin, records(target) + "/" + tid + "/save", {
          expectedRevision: 0,
          values: { note: "target" },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await call(other, records(target) + "/" + foreign + "/save", {
          expectedRevision: 0,
          values: { note: "foreign" },
        })
      ).status,
      200,
    );
    const fields = [
      textField,
      {
        key: "stage",
        label: "Stage",
        type: "enum",
        required: true,
        choices: [
          { key: "open", label: "Open" },
          { key: "done", label: "Done" },
        ],
      },
      { key: "due", label: "Due", type: "date", required: true },
      {
        key: "parent",
        label: "Parent",
        type: "relation",
        required: false,
        targetEntityId: target,
      },
    ];
    await publish(admin, entity, fields);
    const path = records(entity) + "/" + rid,
      values = {
        note: "<script>synthetic</script>",
        stage: "open",
        due: "2026-12-10",
        parent: tid,
      };
    assert.equal(
      (await call(weak, path + "/save", { expectedRevision: 0, values }))
        .status,
      403,
    );
    assert.equal(
      (await call(auditor, path + "/save", { expectedRevision: 0, values }))
        .status,
      403,
    );
    assert.equal(
      (
        await call(admin, path + "/save", {
          expectedRevision: 0,
          values: { ...values, parent: foreign },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call(admin, path + "/save", {
          expectedRevision: 0,
          values: { ...values, stage: "bad" },
        })
      ).status,
      400,
    );
    assert.equal(
      (await call(admin, path + "/save", { expectedRevision: 0, values }))
        .status,
      200,
    );
    assert.equal((await call(other, path)).status, 404);
    assert.equal((await call(other, records(entity))).status, 404);
    assert.equal((await call(auditor, path)).status, 403);
    const list = await (
      await call(admin, records(entity) + "?q=synthetic&field=stage&value=open")
    ).json();
    assert.equal(list.items.length, 1);
    assert.equal(
      (
        await (
          await call(admin, records(entity) + "?view=kanban&group=stage")
        ).json()
      ).groups.some((g) => g.key === "done" && g.items.length === 0),
      true,
    );
    assert.equal(
      (
        await (
          await call(admin, records(entity) + "?view=calendar&month=2026-12")
        ).json()
      ).groups[0].key,
      "2026-12-10",
    );
    assert.equal(
      (
        await (
          await call(admin, records(entity) + "?view=calendar&month=2026-11")
        ).json()
      ).items.length,
      0,
    );
    const html = await (
      await call(
        admin,
        "/auth/studio/entities/" +
          entity +
          "/records?view=calendar&month=2026-12",
      )
    ).text();
    assert.match(html, /Calendario mensual/);
    assert.match(html, /&lt;script&gt;synthetic&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<script>synthetic/);
    assert.match(
      await (await call(admin, "/auth/studio")).text(),
      new RegExp(entity),
    );
    const revised = draft(entity, [
      ...fields,
      { key: "extra", label: "Extra", type: "boolean", required: false },
    ]);
    assert.equal(
      (
        await call(admin, url(entity) + "/draft", {
          expectedRevision: 2,
          draft: revised,
        })
      ).status,
      200,
    );
    assert.equal(
      (await call(admin, url(entity) + "/publish", { expectedRevision: 3 }))
        .status,
      200,
    );
    const race = await Promise.all([
      call(admin, path + "/save", {
        expectedRevision: 1,
        values: { ...values, stage: "done" },
      }),
      call(admin, path + "/save", {
        expectedRevision: 1,
        values: { ...values, stage: "done" },
      }),
    ]);
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
    const detail = await (await call(admin, path)).json();
    assert.equal(detail.current.schema_revision, 2);
    assert.equal(detail.history[1].values_json.stage, "open");
    assert.equal(
      (
        await call(admin, records(target) + "/" + tid + "/delete", {
          expectedRevision: 1,
        })
      ).status,
      409,
    );
    assert.equal(
      (await call(admin, path + "/delete", { expectedRevision: 2 })).status,
      200,
    );
    assert.equal(
      (await call(admin, path + "/save", { expectedRevision: 3, values }))
        .status,
      409,
    );
    assert.equal(
      (await (await call(admin, records(entity))).json()).items.length,
      0,
    );
    assert.equal(
      (await (await call(admin, path)).json()).current.deleted,
      true,
    );
    assert.equal(
      (
        await call(admin, records(target) + "/" + tid + "/delete", {
          expectedRevision: 1,
        })
      ).status,
      200,
    );
    // F06.05: independent entity and grant, never share hidden values.
    const secureEntity = randomUUID(),
      one = randomUUID(),
      two = randomUUID();
    const base = records(secureEntity),
      grants = url(secureEntity) + "/grants";
    const requester = await login(A, "requester-synthetic-a");
    await publish(admin, secureEntity, [
      textField,
      { ...textField, key: "private_note", label: "Private note" },
      {
        key: "private_date",
        label: "Private date",
        type: "date",
        required: false,
      },
    ]);
    for (const id of [one, two])
      assert.equal(
        (
          await call(admin, base + "/" + id + "/save", {
            expectedRevision: 0,
            values: {
              note: "visible",
              private_note: "hidden-unique-token",
              private_date: "2026-12-10",
            },
          })
        ).status,
        200,
      );
    const grant = {
      subject: "requester-synthetic-a",
      role: "requester",
      recordIds: [one],
      readFields: ["note"],
      writeFields: ["note"],
      canExport: false,
      expectedRevision: 0,
    };
    assert.equal((await call(requester, base)).status, 403);
    assert.equal((await call(requester, grants, grant)).status, 403);
    assert.equal((await call(other, grants, grant)).status, 400);
    assert.equal((await call(admin, grants, grant)).status, 200);
    assert.equal((await call(admin, grants, grant)).status, 409);
    assert.equal((await call(requester, base + "/" + two)).status, 403);
    const visible = await (await call(requester, base)).json();
    assert.equal(visible.items.length, 1);
    assert.equal(visible.items[0].record_id, one);
    assert.deepEqual(visible.items[0].values_json, { note: "visible" });
    assert.doesNotMatch(
      JSON.stringify(visible),
      /private_note|hidden-unique-token|private_date/,
    );
    assert.equal(
      (await (await call(requester, base + "?q=hidden-unique-token")).json())
        .items.length,
      0,
    );
    assert.equal(
      (
        await call(
          requester,
          base + "?field=private_note&value=hidden-unique-token",
        )
      ).status,
      400,
    );
    assert.equal(
      (await call(requester, base + "?view=calendar&group=private_date"))
        .status,
      400,
    );
    assert.equal((await call(requester, base + "?export=1")).status, 403);
    assert.equal(
      (
        await call(requester, base + "/" + one + "/save", {
          expectedRevision: 1,
          values: { private_note: "changed" },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await call(requester, base + "/" + one + "/delete", {
          expectedRevision: 1,
        })
      ).status,
      403,
    );
    const edit = await call(requester, base + "/" + one + "/save", {
      expectedRevision: 1,
      values: { note: "edited" },
    });
    assert.equal(edit.status, 200);
    assert.deepEqual((await edit.json()).values_json, { note: "edited" });
    const detailGrant = await (await call(requester, base + "/" + one)).json();
    assert.equal(detailGrant.history.length, 2);
    assert.doesNotMatch(
      JSON.stringify(detailGrant),
      /private_note|hidden-unique-token|private_date/,
    );
    assert.equal(
      (await (await call(admin, base + "/" + one)).json()).current.values_json
        .private_note,
      "hidden-unique-token",
    );
    const bypass = await pool.connect();
    try {
      await bypass.query("BEGIN");
      await bypass.query("SELECT set_config('app.institution_id',$1,true)", [
        A,
      ]);
      await assert.rejects(
        bypass.query(
          "INSERT INTO aulentis.studio_record_revisions(institution_id,entity_id,record_id,revision,schema_revision,values_json,deleted,actor_subject) VALUES($1,$2,$3,3,2,$4,false,$5)",
          [
            A,
            secureEntity,
            one,
            JSON.stringify({
              note: "edited",
              private_note: "attack",
              private_date: "2026-12-10",
            }),
            "requester-synthetic-a",
          ],
        ),
        (e) => e.code === "23514",
      );
      await bypass.query("ROLLBACK");
      await bypass.query("BEGIN");
      await bypass.query("SELECT set_config('app.institution_id',$1,true)", [
        B,
      ]);
      assert.equal(
        (
          await bypass.query(
            "SELECT * FROM aulentis.studio_grants WHERE entity_id=$1",
            [secureEntity],
          )
        ).rowCount,
        0,
      );
      await bypass.query("ROLLBACK");
    } finally {
      bypass.release();
    }
    const recordHtml = await (
      await call(
        requester,
        "/auth/studio/entities/" + secureEntity + "/records/" + one,
      )
    ).text();
    assert.doesNotMatch(
      recordHtml,
      /private_note|hidden-unique-token|Eliminar lógicamente/,
    );
    assert.equal(
      (
        await call(admin, grants, {
          ...grant,
          canExport: true,
          expectedRevision: 1,
        })
      ).status,
      200,
    );
    const exported = await call(requester, base + "?export=1");
    assert.equal(exported.status, 200);
    assert.match(exported.headers.get("content-disposition"), /attachment/);
    assert.doesNotMatch(
      await exported.text(),
      /private_note|hidden-unique-token|private_date/,
    );
    assert.equal(
      (
        await call(admin, grants, {
          ...grant,
          readFields: [],
          writeFields: [],
          canExport: false,
          expectedRevision: 2,
        })
      ).status,
      200,
    );
    assert.equal((await call(requester, base)).status, 403);
    const quota = await pool.query(
      "SELECT aulentis.studio_quota_allows(67108863,9999,1,true) AS exact, aulentis.studio_quota_allows(67108864,9999,1,false) AS bytes, aulentis.studio_quota_allows(0,10000,1,true) AS records, aulentis.studio_quota_allows(0,10000,1,false) AS edit",
    );
    assert.deepEqual(quota.rows[0], {
      exact: true,
      bytes: false,
      records: false,
      edit: true,
    });
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      assert.equal(
        (
          await c.query(
            "SELECT * FROM aulentis.studio_record_revisions WHERE record_id=$1",
            [rid],
          )
        ).rowCount,
        0,
      );
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      await assert.rejects(
        c.query(
          "DELETE FROM aulentis.studio_record_revisions WHERE record_id=$1",
          [rid],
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
