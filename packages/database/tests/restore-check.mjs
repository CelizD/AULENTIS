import assert from "node:assert/strict";
import pg from "pg";
import { withTenant } from "../repository.mjs";
const pool = new pg.Pool({
  connectionString: process.env.TEST_RUNTIME_URL,
  max: 1,
});
try {
  assert.equal(
    (await pool.query("SELECT * FROM aulentis.records")).rowCount,
    0,
  );
  for (const [suffix, slug] of [
    ["1", "a"],
    ["2", "b"],
  ]) {
    const institutionId = "00000000-0000-4000-8000-00000000000" + suffix;
    const result = await withTenant(
      pool,
      { institutionId, subject: "admin-synthetic-" + slug },
      (c) => c.query("SELECT institution_id FROM aulentis.records"),
    );
    assert.equal(result.rowCount, 1);
    assert.equal(result.rows[0].institution_id, institutionId);
  }
  assert.equal(
    (await pool.query("SELECT * FROM aulentis.records")).rowCount,
    0,
  );
} finally {
  await pool.end();
}
