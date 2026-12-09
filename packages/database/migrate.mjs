import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

export async function migrate(connectionString, { through = Infinity } = {}) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query("SET ROLE aulentis_migrator");
    await client.query("SELECT pg_advisory_lock(8020201)");
    await client.query(`CREATE TABLE IF NOT EXISTS aulentis.schema_migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const dir = new URL("./migrations/", import.meta.url);
    const names = (await readdir(dir))
      .filter((n) => /^\d{3}_[a-z_]+\.sql$/.test(n))
      .sort();
    const applied = new Map(
      (
        await client.query(
          "SELECT name,checksum FROM aulentis.schema_migrations",
        )
      ).rows.map((r) => [r.name, r.checksum]),
    );
    if (
      [...applied.keys()].some((name, index) => !names.includes(name)) ||
      names.slice(0, applied.size).some((n) => !applied.has(n))
    )
      throw new Error("Invalid migration history");
    const executed = [];
    for (const [index, name] of names.entries()) {
      const sql = await readFile(new URL(name, dir), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      if (applied.has(name)) {
        if (applied.get(name) !== checksum)
          throw new Error("Migration checksum mismatch");
        continue;
      }
      if (index >= through) break;
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO aulentis.schema_migrations(name,checksum) VALUES($1,$2)",
          [name, checksum],
        );
        await client.query("COMMIT");
        executed.push({ name, checksum });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
    return executed;
  } finally {
    await client.end();
  }
}
