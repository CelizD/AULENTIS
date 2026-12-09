import pg from "pg";
import { createHash } from "node:crypto";
const c = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
await c.connect();
try {
  for (const table of [
    "institutions",
    "campuses",
    "departments",
    "memberships",
    "applications",
    "app_versions",
    "records",
    "audit_events",
    "outbox",
    "schema_migrations",
  ]) {
    const { rows } = await c.query(
      `SELECT row_to_json(t)::text AS row FROM aulentis.${table} t ORDER BY row_to_json(t)::text`,
    );
    console.log(
      table,
      rows.length,
      createHash("sha256").update(JSON.stringify(rows)).digest("hex"),
    );
  }
  const { rows } = await c.query(
    "SELECT conname,pg_get_constraintdef(oid) definition FROM pg_constraint WHERE connamespace='aulentis'::regnamespace ORDER BY conname",
  );
  console.log(
    "constraints",
    rows.length,
    createHash("sha256").update(JSON.stringify(rows)).digest("hex"),
  );
} finally {
  await c.end();
}
