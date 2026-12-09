import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { migrate } from "../migrate.mjs";
import { withTenant, updateRecord, DatabaseError } from "../repository.mjs";

const adminUrl = process.env.TEST_DATABASE_URL;
const runtimeUrl = process.env.TEST_RUNTIME_URL;
const readerUrl = process.env.TEST_READER_URL;
assert.ok(
  adminUrl && runtimeUrl && readerUrl,
  "Isolated PostgreSQL URLs required",
);
const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const a = { institutionId: id(1), subject: "admin-synthetic-a" };
const b = { institutionId: id(2), subject: "admin-synthetic-b" };
const admin = new pg.Client({ connectionString: adminUrl });
const pool = new pg.Pool({ connectionString: runtimeUrl, max: 2 });
const single = new pg.Pool({ connectionString: runtimeUrl, max: 1 });
const reader = new pg.Pool({ connectionString: readerUrl, max: 1 });
const sql = (file) => readFile(new URL("../" + file, import.meta.url), "utf8");
const code = (expected) => (err) => err.code === expected;
const query = (identity, statement, params = []) =>
  withTenant(single, identity, (c) => c.query(statement, params));
const input = (
  expectedRevision,
  operationId = randomUUID(),
  recordId = id(51),
) => ({
  id: recordId,
  expectedRevision,
  operationId,
  values: { synthetic: "value" },
});
const count = async (table, tenant = a) =>
  Number(
    (await query(tenant, `SELECT count(*) FROM aulentis.${table}`)).rows[0]
      .count,
  );

test("F02 PostgreSQL integration", async (t) => {
  await admin.connect();
  try {
    await t.test(
      "AT-F02.01 initial migration, upgrade with fixture and no-op rerun",
      async () => {
        await admin.query(await sql("bootstrap.sql"));
        assert.equal((await migrate(adminUrl, { through: 3 })).length, 3);
        await admin.query(await sql("fixture.sql"));
        assert.equal((await migrate(adminUrl, { through: 4 })).length, 1);
        assert.deepEqual(await migrate(adminUrl, { through: 4 }), []);
        const ledger = (
          await admin.query(
            "SELECT name,checksum FROM aulentis.schema_migrations ORDER BY name",
          )
        ).rows;
        assert.equal(ledger.length, 4);
        console.log("Migration hashes", JSON.stringify(ledger));
        assert.equal(
          (await admin.query("SELECT count(*) FROM aulentis.records")).rows[0]
            .count,
          "2",
        );
      },
    );
    await t.test(
      "AT-F02.02 cross-campus / cross-version FK; names scoped",
      async () => {
        assert.equal(await count("campuses"), 2);
        assert.equal(await count("campuses", b), 1);
        await assert.rejects(
          admin.query(
            "INSERT INTO aulentis.departments(institution_id,campus_id,name) VALUES($1,$2,'invalid')",
            [id(1), id(21)],
          ),
          code("23503"),
        );
        await assert.rejects(
          admin.query(
            "INSERT INTO aulentis.records(institution_id,app_id,schema_version,values_json) VALUES($1,$2,1,'{}')",
            [id(1), id(42)],
          ),
          code("23503"),
        );
        await assert.rejects(
          admin.query(
            "INSERT INTO aulentis.campuses(institution_id,name) VALUES($1,'Campus')",
            [id(1)],
          ),
          code("23505"),
        );
      },
    );
    await t.test(
      "AT-F02.03 / AT-X01 deny by default, cross CRUD, role safety, pooled reset",
      async () => {
        const roles = (
          await admin.query(
            "SELECT rolname,rolsuper,rolbypassrls,rolcreaterole FROM pg_roles WHERE rolname IN ('aulentis_runtime','aulentis_reader','aulentis_test_runtime','aulentis_test_reader')",
          )
        ).rows;
        assert.equal(roles.length, 4);
        assert.ok(
          roles.every(
            (r) => !r.rolsuper && !r.rolbypassrls && !r.rolcreaterole,
          ),
        );
        const tables = (
          await admin.query(
            "SELECT relrowsecurity,relforcerowsecurity,pg_get_userbyid(relowner) owner FROM pg_class WHERE relnamespace='aulentis'::regnamespace AND relkind='r' AND relname <> 'schema_migrations'",
          )
        ).rows;
        assert.equal(tables.length, 9);
        assert.ok(
          tables.every(
            (r) =>
              r.relrowsecurity &&
              r.relforcerowsecurity &&
              r.owner === "aulentis_migrator",
          ),
        );
        assert.equal(
          (await single.query("SELECT * FROM aulentis.records")).rowCount,
          0,
        );
        await assert.rejects(
          single.query(
            "INSERT INTO aulentis.records(institution_id,app_id,schema_version,values_json) VALUES($1,$2,1,'{}')",
            [id(1), id(41)],
          ),
          code("42501"),
        );
        assert.equal(
          (await single.query("UPDATE aulentis.records SET revision=2"))
            .rowCount,
          0,
        );
        assert.equal(
          (await single.query("DELETE FROM aulentis.records")).rowCount,
          0,
        );
        assert.equal(
          (
            await query(a, "SELECT * FROM aulentis.records WHERE id=$1", [
              id(52),
            ])
          ).rowCount,
          0,
        );
        assert.equal(
          (
            await query(a, "SELECT * FROM aulentis.records WHERE id=$1", [
              randomUUID(),
            ])
          ).rowCount,
          0,
        );
        await assert.rejects(
          query(
            a,
            "INSERT INTO aulentis.records(institution_id,app_id,schema_version,values_json) VALUES($1,$2,1,'{}')",
            [id(2), id(42)],
          ),
          code("DATABASE_FAILURE"),
        );
        await assert.rejects(
          query(
            a,
            "UPDATE aulentis.records SET institution_id=$1 WHERE id=$2",
            [id(2), id(51)],
          ),
          code("DATABASE_FAILURE"),
        );
        assert.equal(
          (
            await query(
              a,
              "UPDATE aulentis.records SET revision=3 WHERE id=$1",
              [id(52)],
            )
          ).rowCount,
          0,
        );
        assert.equal(
          (await query(a, "DELETE FROM aulentis.records WHERE id=$1", [id(52)]))
            .rowCount,
          0,
        );
        assert.equal(
          (await query(b, "SELECT id FROM aulentis.records")).rows[0].id,
          id(52),
        );
        assert.equal(
          (await single.query("SELECT * FROM aulentis.records")).rowCount,
          0,
        );
        await assert.rejects(
          withTenant(single, { ...a, subject: "suspended" }, () => null),
          code("ACCESS_DENIED"),
        );
        await assert.rejects(
          withTenant(single, { ...a, subject: b.subject }, () => null),
          code("ACCESS_DENIED"),
        );
        assert.equal(
          (await single.query("SELECT * FROM aulentis.records")).rowCount,
          0,
        );
        await assert.rejects(
          withTenant(reader, a, (c) =>
            c.query("UPDATE aulentis.records SET revision=4"),
          ),
          code("DATABASE_FAILURE"),
        );
        assert.equal(
          (
            await withTenant(reader, a, (c) =>
              c.query("SELECT id FROM aulentis.records"),
            )
          ).rowCount,
          1,
        );
      },
    );
    await t.test(
      "AT-F02.04 concurrent optimistic writes, unique operation and atomic rollback",
      async () => {
        // Two transactions acquire separate clients and synchronize before the UPDATE.
        let arrivals = 0,
          release;
        const ready = new Promise((resolve) => {
          release = resolve;
        });
        const synchronizedPool = {
          connect: async () => {
            const client = await pool.connect();
            return {
              release: (discard) => client.release(discard),
              query: async (...args) => {
                if (args[0].startsWith("UPDATE aulentis.records")) {
                  if (++arrivals === 2) release();
                  await ready;
                }
                return client.query(...args);
              },
            };
          },
        };
        const results = await Promise.allSettled([
          updateRecord(synchronizedPool, a, input(1)),
          updateRecord(synchronizedPool, a, input(1)),
        ]);
        assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
        assert.equal(
          results.find((r) => r.status === "rejected").reason.code,
          "CONFLICT",
        );
        assert.equal(await count("outbox"), 1);
        assert.equal(await count("audit_events"), 1);
        const operationId = (
          await query(a, "SELECT operation_id FROM aulentis.outbox")
        ).rows[0].operation_id;
        await assert.rejects(
          updateRecord(pool, a, input(2, operationId)),
          code("CONFLICT"),
        );
        assert.equal(
          (await query(a, "SELECT revision FROM aulentis.records")).rows[0]
            .revision,
          2,
        );
        await assert.rejects(
          withTenant(pool, a, async (c) => {
            await c.query(
              "UPDATE aulentis.records SET revision=3 WHERE id=$1",
              [id(51)],
            );
            await c.query(
              "INSERT INTO aulentis.outbox(institution_id,operation_id,record_id,revision,event_type) VALUES($1,$2,$3,3,'record.updated')",
              [id(1), randomUUID(), id(51)],
            );
            throw new DatabaseError("FORCED_ROLLBACK");
          }),
          code("FORCED_ROLLBACK"),
        );
        assert.equal(await count("outbox"), 1);
        assert.equal(
          (await query(a, "SELECT revision FROM aulentis.records")).rows[0]
            .revision,
          2,
        );
        assert.equal(await count("outbox", b), 0);
      },
    );
    await t.test(
      "AT-F02.05 append-only audit and sanitized error",
      async () => {
        await assert.rejects(
          query(a, "UPDATE aulentis.audit_events SET action='record.updated'"),
          code("DATABASE_FAILURE"),
        );
        await assert.rejects(
          query(a, "DELETE FROM aulentis.audit_events"),
          code("DATABASE_FAILURE"),
        );
        await assert.rejects(
          query(
            a,
            "INSERT INTO aulentis.audit_events(institution_id,actor_subject,action,target_id,correlation_id) VALUES($1,$2,'secret-payload',$3,$4)",
            [id(1), a.subject, id(51), randomUUID()],
          ),
          (err) => err.message === "DATABASE_FAILURE" && !err.detail,
        );
        assert.equal(await count("audit_events"), 1);
        assert.equal(await count("audit_events", b), 0);
      },
    );
  } finally {
    await Promise.all([admin.end(), pool.end(), single.end(), reader.end()]);
  }
});
