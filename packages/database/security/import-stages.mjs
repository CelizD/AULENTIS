import { loadStage, stageFingerprint } from "./import-confirm.mjs";
import { authorize, SecurityError, validTenant } from "./store.mjs";
import { mappingHistory } from "./imports.mjs";
import { studioRead } from "./studio.mjs";
import { studioFields } from "../../domain/studio-records.mjs";
import {
  validateNaturalKeys,
  validateStagedRows,
} from "./stage-validation.mjs";
const metadata =
  "id,receipt_id,mapping_version,entity_id,schema_revision,sheet,natural_keys,duplicate_strategy,total,valid,invalid,skipped,created_at,expires_at";
export async function stageImport(c, a, id, sha, options, source) {
  authorize(a, "studio.manage", true);
  const history = await mappingHistory(c, a, id, sha);
  if (history.version !== options.mappingVersion)
    throw new SecurityError(409, "MAPPING_VERSION_CONFLICT");
  const saved = history.items[0];
  const schema = await studioRead(c, a, saved.entity_id, null);
  if (schema.activePublished !== saved.schema_revision)
    throw new SecurityError(409, "STALE_SCHEMA");
  const snapshot = schema.published.snapshot;
  const mapping = {
    ...saved.configuration,
    schemaRevision: saved.schema_revision,
  };
  validateNaturalKeys(snapshot, mapping, options.naturalKeys);
  const entities = new Set(),
    records = new Set();
  for (const field of studioFields(snapshot).filter(
    (f) => f.type === "relation",
  )) {
    const target = field.targetEntityId;
    if (!entities.has(target)) {
      // Never allow a retired or foreign relation target, even if an old row exists.
      const targetSchema = await studioRead(c, a, target, null);
      if (!targetSchema.activePublished)
        throw new SecurityError(409, "STALE_RELATION_SCHEMA");
      entities.add(target);
    }
    const ids = [
      ...new Set(
        source.rows
          .map((r) => r.values[field.key])
          .filter(
            (v) =>
              typeof v === "string" && validTenant(v) && v === v.toLowerCase(),
          ),
      ),
    ];
    if (ids.length) {
      const found = (
        await c.query(
          "SELECT record_id FROM (SELECT DISTINCT ON(record_id) record_id,deleted FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 AND record_id=ANY($3::uuid[]) ORDER BY record_id,revision DESC) q WHERE NOT deleted",
          [a.institutionId, target, ids],
        )
      ).rows;
      for (const r of found) records.add(target + ":" + r.record_id);
    }
  }
  const existing = (
    await c.query(
      `SELECT record_id,revision,schema_revision,(SELECT jsonb_object_agg(k, q.values_json->k) FROM unnest($3::text[]) AS keys(k)) AS key_values
  FROM (SELECT DISTINCT ON(record_id) record_id,revision,schema_revision,values_json,deleted FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 ORDER BY record_id,revision DESC) q WHERE NOT deleted LIMIT 10001`,
      [a.institutionId, saved.entity_id, options.naturalKeys],
    )
  ).rows;
  if (existing.length > 10000)
    throw new SecurityError(409, "STAGE_TARGET_LIMIT");
  // A changed field type/scale could hide a duplicate. Require migrated target records.
  if (existing.some((r) => r.schema_revision !== saved.schema_revision))
    throw new SecurityError(409, "STALE_TARGET_SCHEMA");
  const context = {
    tenantId: a.institutionId,
    resolveEntity: (id) =>
      entities.has(id)
        ? { entityId: id, tenantId: a.institutionId }
        : undefined,
    resolveRecord: (entity, id) =>
      records.has(entity + ":" + id)
        ? { id, entityId: entity, tenantId: a.institutionId }
        : undefined,
  };
  const result = validateStagedRows(
    snapshot,
    mapping,
    options,
    source,
    context,
    existing,
  );
  const rows = JSON.stringify(result.rows),
    errors = JSON.stringify(result.errors);
  // PostgreSQL jsonb text adds whitespace; allow a conservative margin.
  if (
    Buffer.byteLength(rows) > 4_000_000 ||
    Buffer.byteLength(errors) > 4_000_000
  )
    throw new SecurityError(413, "STAGE_LIMIT_EXCEEDED");
  await c.query(
    "DELETE FROM aulentis.import_stages WHERE institution_id=$1 AND expires_at<=now()",
    [a.institutionId],
  );
  try {
    const batch = (
      await c.query(
        `INSERT INTO aulentis.import_stages(institution_id,receipt_id,mapping_version,entity_id,schema_revision,sheet,natural_keys,duplicate_strategy,total,valid,invalid,skipped,rows_json,errors_json,actor_subject) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING ${metadata}`,
        [
          a.institutionId,
          id,
          options.mappingVersion,
          saved.entity_id,
          saved.schema_revision,
          mapping.sheet,
          options.naturalKeys,
          options.strategy,
          result.total,
          result.valid,
          result.invalid,
          result.skipped,
          rows,
          errors,
          a.subject,
        ],
      )
    ).rows[0];
    return {
      ...batch,
      stage_hash: stageFingerprint(await loadStage(c, a, batch.id)),
      diagnostics: result.errors.slice(0, 100),
      errorCount: result.errors.length,
    };
  } catch (e) {
    if (e.code === "P0703") throw new SecurityError(409, "STAGE_QUOTA");
    throw e;
  }
}
export async function readStage(c, a, id, report = false) {
  authorize(a, "studio.manage", true);
  if (!validTenant(id)) throw new SecurityError(400, "INVALID_STAGE_ID");
  const row = (
    await c.query(
      `SELECT ${metadata},${report ? "errors_json" : "jsonb_array_length(errors_json) AS error_count"} FROM aulentis.import_stages WHERE institution_id=$1 AND id=$2 AND expires_at>now()`,
      [a.institutionId, id],
    )
  ).rows[0];
  if (!row) throw new SecurityError(404, "NOT_FOUND");
  return { ...row, stage_hash: stageFingerprint(await loadStage(c, a, id)) };
}
