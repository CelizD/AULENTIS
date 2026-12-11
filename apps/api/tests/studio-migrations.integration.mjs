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
test("AT-X03 F06.06 migration lifecycle, security, batches and rollback", async () => {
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
      requester = await login(A, "requester-synthetic-a");
    // AT-X03 / F06.06: dry run, stale plan, atomic migration and compensating rollback.
    const migrEntity = randomUUID(),
      migrId = randomUUID(),
      migrId2 = randomUUID();
    const migrBase = records(migrEntity),
      migrUrl = url(migrEntity),
      migration = migrUrl + "/migrations";
    await publish(admin, migrEntity, [
      textField,
      { ...textField, key: "private_note", label: "Private note" },
    ]);
    for (const id of [migrId, migrId2])
      assert.equal(
        (
          await call(admin, migrBase + "/" + id + "/save", {
            expectedRevision: 0,
            values: { note: "original", private_note: "private-old" },
          })
        ).status,
        200,
      );
    for (let i = 0; i < 19; i++)
      await store.recordWrite(admin, migrEntity, randomUUID(), "save", {
        expectedRevision: 0,
        values: { note: "batch", private_note: "private-old" },
      });
    const oldSnapshot = await (
      await call(admin, migrUrl + "?revision=2")
    ).json();
    const migrGrant = {
      subject: "requester-synthetic-a",
      role: "requester",
      recordIds: [migrId],
      readFields: ["note"],
      writeFields: ["note"],
      canExport: true,
      expectedRevision: 0,
    };
    assert.equal(
      (await call(admin, migrUrl + "/grants", migrGrant)).status,
      200,
    );
    const v2 = draft(migrEntity, [
      { ...textField, key: "renamed", label: "Renamed" },
      { ...textField, key: "note", label: "New meaning" },
    ]);
    assert.equal(
      (
        await call(admin, migrUrl + "/draft", {
          expectedRevision: 2,
          draft: v2,
        })
      ).status,
      200,
    );
    assert.equal(
      (await call(admin, migrUrl + "/publish", { expectedRevision: 3 })).status,
      409,
    );
    const mapping = {
      renamed: { from: "note" },
      note: { literal: "new-value" },
    };
    const plan = { expectedRevision: 3, mapping };
    assert.equal(
      (await call(requester, migration + "/preview", plan)).status,
      403,
    );
    assert.equal((await call(other, migration + "/preview", plan)).status, 404);
    assert.equal((await call(weak, migration + "/preview", plan)).status, 403);
    assert.equal(
      (
        await call(admin, migration + "/preview", {
          ...plan,
          mapping: { renamed: { from: "missing" } },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call(admin, migration + "/preview", {
          ...plan,
          mapping: { renamed: { literal: 99 } },
        })
      ).status,
      409,
    );
    const preview = await (
      await call(admin, migration + "/preview", plan)
    ).json();
    assert.equal(preview.records, 21);
    assert.equal(preview.batches, 2);
    assert.equal(preview.targetRevision, 4);
    assert.equal(
      (await (await call(admin, migrBase + "/" + migrId)).json()).current
        .schema_revision,
      2,
    );
    assert.equal(
      (
        await call(admin, migrBase + "/" + migrId + "/save", {
          expectedRevision: 1,
          values: { note: "edited-before", private_note: "private-old" },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await call(admin, migration + "/apply", {
          ...plan,
          previewHash: preview.previewHash,
        })
      ).status,
      409,
    );
    const fresh = await (
      await call(admin, migration + "/preview", plan)
    ).json();
    const applied = await call(admin, migration + "/apply", {
      ...plan,
      previewHash: fresh.previewHash,
    });
    assert.equal(applied.status, 200);
    let migratedDetail = await (
      await call(admin, migrBase + "/" + migrId)
    ).json();
    assert.equal(migratedDetail.current.schema_revision, 4);
    assert.deepEqual(migratedDetail.current.values_json, {
      renamed: "edited-before",
      note: "new-value",
    });
    assert.equal(
      migratedDetail.history[1].values_json.private_note,
      "private-old",
    );
    assert.deepEqual(
      (await (await call(admin, migrUrl + "?revision=2")).json()).snapshot,
      oldSnapshot.snapshot,
    );
    assert.equal(
      (
        await call(admin, migrBase + "/" + migrId + "/save", {
          expectedRevision: 2,
          values: { renamed: "stale", note: "stale" },
        })
      ).status,
      409,
    );
    assert.equal((await call(requester, migrBase)).status, 403);
    assert.equal(
      (
        await call(admin, migrUrl + "/grants", {
          ...migrGrant,
          readFields: ["note"],
          writeFields: [],
          expectedRevision: 2,
        })
      ).status,
      200,
    );
    const delegated = await (
      await call(requester, migrBase + "/" + migrId)
    ).json();
    assert.equal(delegated.history.length, 1);
    assert.equal(delegated.current.values_json.note, "new-value");
    assert.doesNotMatch(JSON.stringify(delegated), /private-old|edited-before/);
    const rb = { expectedRevision: 4, migrationRevision: 4 };
    const rbPreview = await (
      await call(admin, migration + "/rollback-preview", rb)
    ).json();
    assert.equal(rbPreview.targetRevision, 6);
    assert.equal(
      (
        await call(admin, migration + "/rollback", {
          ...rb,
          previewHash: rbPreview.previewHash,
        })
      ).status,
      200,
    );
    migratedDetail = await (await call(admin, migrBase + "/" + migrId)).json();
    assert.equal(migratedDetail.current.schema_revision, 6);
    assert.equal(migratedDetail.current.values_json.note, "edited-before");
    assert.equal(
      migratedDetail.current.values_json.private_note,
      "private-old",
    );
    assert.equal(migratedDetail.history[1].schema_revision, 4);
    assert.equal((await call(requester, migrBase)).status, 403);
    const receipts = await (await call(admin, migration)).json();
    assert.deepEqual(
      receipts.items.map((r) => r.operation),
      ["rollback", "migrate"],
    );
    assert.equal((await (await call(other, migration)).json()).items.length, 0);
    assert.equal(
      (await call(admin, migration + "/rollback-preview", rb)).status,
      409,
    );

    // Second migration: ensure even a new record created and deleted after migration blocks rollback.
    await store.studioWrite(admin, migrEntity, "draft", {
      expectedRevision: 6,
      draft: v2,
    });
    const secondPlan = { expectedRevision: 7, mapping };
    const second = await store.studioMigration(
      admin,
      migrEntity,
      "preview",
      secondPlan,
    );
    await store.studioMigration(admin, migrEntity, "apply", {
      ...secondPlan,
      previewHash: second.previewHash,
    });
    const late = randomUUID();
    await store.recordWrite(admin, migrEntity, late, "save", {
      expectedRevision: 0,
      values: { renamed: "late", note: "late" },
    });
    await store.recordWrite(admin, migrEntity, late, "delete", {
      expectedRevision: 1,
    });
    await assert.rejects(
      store.studioMigration(admin, migrEntity, "rollback-preview", {
        expectedRevision: 8,
        migrationRevision: 8,
      }),
      (e) => e.status === 409 && e.message === "MIGRATION_CHANGED",
    );
    const direct = await pool.connect();
    try {
      await direct.query("BEGIN");
      await direct.query("SELECT set_config('app.institution_id',$1,true)", [
        B,
      ]);
      assert.equal(
        (
          await direct.query(
            "SELECT * FROM aulentis.studio_migrations WHERE entity_id=$1",
            [migrEntity],
          )
        ).rowCount,
        0,
      );
      await direct.query("ROLLBACK");
      await direct.query("BEGIN");
      await direct.query("SELECT set_config('app.institution_id',$1,true)", [
        A,
      ]);
      await assert.rejects(
        direct.query(
          "UPDATE aulentis.studio_migrations SET record_count=0 WHERE entity_id=$1",
          [migrEntity],
        ),
        (e) => e.code === "42501",
      );
      await direct.query("ROLLBACK");
      await direct.query("BEGIN");
      await direct.query("SELECT set_config('app.institution_id',$1,true)", [
        A,
      ]);
      await assert.rejects(
        direct.query(
          "INSERT INTO aulentis.studio_record_revisions(institution_id,entity_id,record_id,revision,schema_revision,values_json,deleted,actor_subject,migration_revision) SELECT institution_id,entity_id,record_id,revision+1,schema_revision,values_json,false,actor_subject,migration_revision FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 AND record_id=$3 ORDER BY revision DESC LIMIT 1",
          [A, migrEntity, migrId],
        ),
        (e) => e.code === "23514",
      );
      await direct.query("ROLLBACK");
      await direct.query("BEGIN");
      await direct.query("SELECT set_config('app.institution_id',$1,true)", [
        A,
      ]);
      for (const [rev, state] of [
        [9, "draft"],
        [10, "published"],
      ])
        await direct.query(
          "INSERT INTO aulentis.studio_versions(institution_id,entity_id,revision,state,snapshot,actor_subject) SELECT institution_id,entity_id,$3,$4,snapshot,actor_subject FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 AND revision=8",
          [A, migrEntity, rev, state],
        );
      await direct.query(
        "INSERT INTO aulentis.studio_migrations(institution_id,entity_id,published_revision,previous_revision,operation,record_count,plan_hash,actor_subject) VALUES($1,$2,10,8,'migrate',0,$3,'admin-synthetic-a')",
        [A, migrEntity, "a".repeat(64)],
      );
      await assert.rejects(
        direct.query("SET CONSTRAINTS ALL IMMEDIATE"),
        (e) => e.code === "23514",
      );
      await direct.query("ROLLBACK");
    } finally {
      direct.release();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
