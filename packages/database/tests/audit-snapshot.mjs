import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createPool } from "../security/pool.mjs";
const db = createPool(process.env.TEST_DATABASE_URL);
const runtime = createPool(process.env.TEST_RUNTIME_URL);
const tables = [
  "onboarding_events",
  "organization_events",
  "membership_events",
  "security_events",
  "institution_settings",
];
try {
  for (const table of tables) {
    const result = await db.query(
      "SELECT to_jsonb(t)::text AS row FROM aulentis." +
        table +
        " t ORDER BY to_jsonb(t)::text",
    );
    const digest = createHash("sha256")
      .update(JSON.stringify(result.rows))
      .digest("hex");
    console.log(table, result.rowCount, digest);
    assert.ok(result.rowCount > 0);
  }
  const c = await runtime.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('app.institution_id',$1,true)", [
      "00000000-0000-4000-8000-000000000001",
    ]);
    for (const table of tables) {
      assert.equal(
        (
          await c.query(
            "SELECT 1 FROM aulentis." + table + " WHERE institution_id=$1",
            ["00000000-0000-4000-8000-000000000002"],
          )
        ).rowCount,
        0,
      );
      await c.query("SAVEPOINT immutable");
      await assert.rejects(c.query("DELETE FROM aulentis." + table), {
        code: "42501",
      });
      await c.query("ROLLBACK TO SAVEPOINT immutable");
    }
    await c.query("ROLLBACK");
  } finally {
    c.release();
  }
} finally {
  await db.end();
  await runtime.end();
}
