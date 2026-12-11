import { createHash } from "node:crypto";
import { authorize, SecurityError, validTenant } from "./store.mjs";
import { validateStudioDraft } from "../../domain/studio-editor.mjs";
import { studioFields } from "../../domain/studio-records.mjs";
import { validateMapping, mapRecord } from "../../domain/studio-migration.mjs";
import { canonical } from "./studio-records.mjs";
const invalid = () => new SecurityError(400, "INVALID_MIGRATION");
const conflict = (code = "MIGRATION_CONFLICT") => new SecurityError(409, code);
const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const LIMIT = 100,
  BATCH = 20;
const keys = (s) => studioFields(s).map((f) => f.key);
async function version(c, a, entity, revision = null, state = null) {
  return (
    await c.query(
      "SELECT revision,state,snapshot FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 AND ($3::integer IS NULL OR revision=$3) AND ($4::text IS NULL OR state=$4) ORDER BY revision DESC LIMIT 1",
      [a.institutionId, entity, revision, state],
    )
  ).rows[0];
}
async function checkSnapshot(c, a, snapshot) {
  const r = await c.query(
    "SELECT DISTINCT entity_id FROM aulentis.studio_versions WHERE institution_id=$1 AND state='published' AND NOT EXISTS (SELECT 1 FROM aulentis.studio_versions r WHERE r.institution_id=$1 AND r.entity_id=studio_versions.entity_id AND r.state='retired')",
    [a.institutionId],
  );
  const ids = new Set(r.rows.map((x) => x.entity_id));
  try {
    return validateStudioDraft(snapshot, {
      tenantId: a.institutionId,
      resolveEntity: (id) =>
        ids.has(id) ? { entityId: id, tenantId: a.institutionId } : undefined,
    });
  } catch {
    throw conflict("MIGRATION_SCHEMA_INVALID");
  }
}
async function currentRows(c, a, entity) {
  return (
    await c.query(
      `WITH current_rows AS (SELECT DISTINCT ON(record_id) record_id,revision,schema_revision,values_json,deleted,migration_revision FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 ORDER BY record_id,revision DESC)
  SELECT * FROM current_rows WHERE NOT deleted ORDER BY record_id LIMIT 101`,
      [a.institutionId, entity],
    )
  ).rows;
}
async function appendVersion(c, a, entity, revision, state, snapshot) {
  await c.query(
    "INSERT INTO aulentis.studio_versions(institution_id,entity_id,revision,state,snapshot,actor_subject) VALUES($1,$2,$3,$4,$5,$6)",
    [
      a.institutionId,
      entity,
      revision,
      state,
      JSON.stringify(snapshot),
      a.subject,
    ],
  );
}
export async function studioMigration(c, a, entity, operation, input) {
  authorize(a, "studio.manage", true);
  if (!validTenant(entity) || entity !== entity.toLowerCase()) throw invalid();
  if (operation === "history") {
    return {
      items: (
        await c.query(
          "SELECT published_revision,previous_revision,operation,reverted_revision,record_count,plan_hash,created_at FROM aulentis.studio_migrations WHERE institution_id=$1 AND entity_id=$2 ORDER BY published_revision DESC LIMIT 100",
          [a.institutionId, entity],
        )
      ).rows,
    };
  }
  const rollback = operation === "rollback-preview" || operation === "rollback";
  const apply = operation === "apply" || operation === "rollback";
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some(
      (k) =>
        ![
          "expectedRevision",
          ...(rollback ? ["migrationRevision"] : ["mapping"]),
          ...(apply ? ["previewHash"] : []),
        ].includes(k),
    ) ||
    !Number.isInteger(input.expectedRevision) ||
    input.expectedRevision < 1 ||
    input.expectedRevision > 1000 ||
    (rollback &&
      (!Number.isInteger(input.migrationRevision) ||
        input.migrationRevision < 1 ||
        input.migrationRevision > 1000)) ||
    (apply &&
      (typeof input.previewHash !== "string" ||
        !/^[0-9a-f]{64}$/.test(input.previewHash)))
  )
    throw invalid();
  const current = await version(c, a, entity),
    previous = await version(c, a, entity, null, "published");
  if (!current || !previous) throw new SecurityError(404, "NOT_FOUND");
  if (
    current.revision !== input.expectedRevision ||
    current.state !== (rollback ? "published" : "draft") ||
    current.revision + (rollback ? 2 : 1) > 1000
  )
    throw conflict();
  let snapshot = current.snapshot,
    migrated = null;
  if (rollback) {
    migrated = (
      await c.query(
        "SELECT * FROM aulentis.studio_migrations WHERE institution_id=$1 AND entity_id=$2 AND published_revision=$3 AND operation='migrate'",
        [a.institutionId, entity, input.migrationRevision],
      )
    ).rows[0];
    if (!migrated || migrated.published_revision !== current.revision)
      throw conflict();
    snapshot = (
      await version(c, a, entity, migrated.previous_revision, "published")
    ).snapshot;
  } else {
    try {
      validateMapping(snapshot, input.mapping);
    } catch {
      throw invalid();
    }
    if (
      Object.values(input.mapping).some(
        (rule) =>
          Object.hasOwn(rule, "from") &&
          !keys(previous.snapshot).includes(rule.from),
      )
    )
      throw invalid();
  }
  snapshot = await checkSnapshot(c, a, snapshot);
  const rows = await currentRows(c, a, entity);
  if (rows.length > LIMIT) throw conflict("MIGRATION_BATCH_LIMIT");
  if (rollback && rows.length !== migrated.record_count)
    throw conflict("MIGRATION_CHANGED");
  // Detect all post-migration changes, including newly created and deleted rows.
  if (
    rollback &&
    (
      await c.query(
        "SELECT 1 FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 AND schema_revision=$3 AND migration_revision IS NULL LIMIT 1",
        [a.institutionId, entity, current.revision],
      )
    ).rowCount
  )
    throw conflict("MIGRATION_CHANGED");
  const outputs = [];
  for (const row of rows) {
    if (row.revision >= 10000) throw conflict("RECORD_REVISION_LIMIT");
    let raw;
    if (rollback) {
      if (row.migration_revision !== current.revision)
        throw conflict("MIGRATION_CHANGED");
      raw = (
        await c.query(
          "SELECT values_json FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 AND record_id=$3 AND revision=$4",
          [a.institutionId, entity, row.record_id, row.revision - 1],
        )
      ).rows[0]?.values_json;
      if (!raw) throw conflict();
    } else {
      try {
        // Records pinned to an older compatible snapshot may lack new optional fields.
        raw = mapRecord(
          input.mapping,
          row.values_json,
          keys(previous.snapshot),
        );
      } catch {
        throw invalid();
      }
    }
    try {
      outputs.push({
        record_id: row.record_id,
        revision: row.revision + 1,
        values_json: await canonical(c, a, snapshot, raw),
      });
    } catch (e) {
      if (e instanceof SecurityError && [400, 404].includes(e.status))
        throw conflict("MIGRATION_RECORD_INVALID");
      throw e;
    }
  }
  const target = current.revision + (rollback ? 2 : 1);
  const grants = (
    await c.query(
      "SELECT subject,revision FROM aulentis.studio_grants WHERE institution_id=$1 AND entity_id=$2 ORDER BY subject",
      [a.institutionId, entity],
    )
  ).rows;
  if (grants.some((g) => g.revision === 10000))
    throw conflict("GRANT_REVISION_LIMIT");
  const planHash = digest([
    a.institutionId,
    a.subject,
    entity,
    rollback ? "rollback" : "migrate",
    current.revision,
    previous.revision,
    snapshot,
    rows,
    outputs,
    grants,
    input.mapping ?? null,
    input.migrationRevision ?? null,
  ]);
  const quota = (
    await c.query(
      "SELECT coalesce(sum(octet_length(values_json::text)),0) AS bytes FROM aulentis.studio_record_revisions WHERE institution_id=$1",
      [a.institutionId],
    )
  ).rows[0];
  // Exact PostgreSQL JSONB serialized size, including spaces and numeric representation.
  const bytes = (
    await c.query(
      "SELECT coalesce(sum(octet_length((x->'values_json')::text)),0)::bigint AS bytes,max(octet_length((x->'values_json')::text)) AS max FROM jsonb_array_elements($1::jsonb) x",
      [JSON.stringify(outputs)],
    )
  ).rows[0];
  if (
    Number(quota.bytes) + Number(bytes.bytes) > 67108864 ||
    Number(bytes.max) > 150000
  )
    throw conflict("STUDIO_QUOTA_EXCEEDED");
  const report = {
    previewHash: planHash,
    previousRevision: previous.revision,
    targetRevision: target,
    records: outputs.length,
    batches: Math.ceil(outputs.length / BATCH),
    additionalBytes: Number(bytes.bytes),
    operation: rollback ? "rollback" : "migrate",
  };
  if (!apply) return report;
  if (input.previewHash !== planHash) throw conflict("STALE_MIGRATION_PREVIEW");
  if (rollback)
    await appendVersion(c, a, entity, target - 1, "draft", snapshot);
  await appendVersion(c, a, entity, target, "published", snapshot);
  await c.query(
    "INSERT INTO aulentis.studio_migrations(institution_id,entity_id,published_revision,previous_revision,operation,reverted_revision,record_count,plan_hash,actor_subject) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [
      a.institutionId,
      entity,
      target,
      previous.revision,
      report.operation,
      rollback ? current.revision : null,
      outputs.length,
      planHash,
      a.subject,
    ],
  );
  // Revoke all delegated grants atomically; explicit reauthorization required.
  await c.query(
    "UPDATE aulentis.studio_grants SET read_fields='{}',write_fields='{}',can_export=false,revision=revision+1 WHERE institution_id=$1 AND entity_id=$2",
    [a.institutionId, entity],
  );
  try {
    for (let i = 0; i < outputs.length; i += BATCH)
      await c.query(
        `INSERT INTO aulentis.studio_record_revisions(institution_id,entity_id,record_id,revision,schema_revision,values_json,deleted,actor_subject,migration_revision)
    SELECT $1,$2,x.record_id,x.revision,$3,x.values_json,false,$4,$3 FROM jsonb_to_recordset($5::jsonb) AS x(record_id uuid,revision integer,values_json jsonb) ORDER BY x.record_id`,
        [
          a.institutionId,
          entity,
          target,
          a.subject,
          JSON.stringify(outputs.slice(i, i + BATCH)),
        ],
      );
  } catch (e) {
    if (e.code === "P0605") throw conflict("STUDIO_QUOTA_EXCEEDED");
    throw e;
  }
  return { ...report, applied: true };
}
