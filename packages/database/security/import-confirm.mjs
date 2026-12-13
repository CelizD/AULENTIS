import { moneyTotals } from "./import-money.mjs";
import { randomUUID, createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { authorize, SecurityError, validTenant } from "./store.mjs";
import { mappingHistory } from "./imports.mjs";
import { studioRead } from "./studio.mjs";
import { recordWrite } from "./studio-records.mjs";
import { studioFields } from "../../domain/studio-records.mjs";
import { naturalKey, validateNaturalKeys } from "./stage-validation.mjs";
export const COMMIT_LIMIT = 100;
const conflict = (code) => new SecurityError(409, code);
const bad = () => new SecurityError(400, "INVALID_IMPORT_CONFIRMATION");
export function confirmationInput(input) {
  if (
    !input ||
    typeof input !== "object" ||
    Object.keys(input).sort().join(",") !== "idempotencyKey,stageHash" ||
    typeof input.stageHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(input.stageHash) ||
    typeof input.idempotencyKey !== "string" ||
    !validTenant(input.idempotencyKey) ||
    input.idempotencyKey !== input.idempotencyKey.toLowerCase()
  )
    throw bad();
  return input;
}
export function stageFingerprint(s) {
  // rows_text is canonical JSONB serialization from PostgreSQL, not client input.
  return createHash("sha256")
    .update(
      JSON.stringify([
        s.id,
        s.receipt_id,
        s.sha256,
        s.mapping_version,
        s.entity_id,
        s.schema_revision,
        s.sheet,
        s.natural_keys,
        s.duplicate_strategy,
        s.total,
        s.valid,
        s.invalid,
        s.skipped,
        s.rows_text,
      ]),
    )
    .digest("hex");
}
export async function loadStage(c, a, id) {
  const s = (
    await c.query(
      "SELECT s.*,s.rows_json::text AS rows_text,r.sha256 FROM aulentis.import_stages s JOIN aulentis.import_receipts r ON r.institution_id=s.institution_id AND r.id=s.receipt_id WHERE s.institution_id=$1 AND s.id=$2 AND s.expires_at>now()",
      [a.institutionId, id],
    )
  ).rows[0];
  if (!s) throw new SecurityError(404, "NOT_FOUND");
  return s;
}
const outcomeColumns =
  "stage_id,receipt_id,mapping_version,entity_id,schema_revision,stage_hash,idempotency_key,state,row_count,created_at";
async function outcome(c, a, id) {
  return (
    await c.query(
      `SELECT ${outcomeColumns} FROM aulentis.import_outcomes WHERE institution_id=$1 AND stage_id=$2`,
      [a.institutionId, id],
    )
  ).rows[0];
}
export async function readOutcome(c, a, id) {
  authorize(a, "studio.manage", true);
  if (!validTenant(id)) throw bad();
  const result = await outcome(c, a, id);
  if (!result) throw new SecurityError(404, "NOT_FOUND");
  return result;
}
export function validateCommitPlan(stage, existing) {
  if (
    stage.invalid !== 0 ||
    stage.valid !== stage.total ||
    stage.valid < 1 ||
    stage.valid > COMMIT_LIMIT ||
    stage.rows_json.length !== stage.valid
  )
    throw conflict("STAGE_NOT_COMMITTABLE");
  const byKey = new Map(),
    seen = new Set(),
    sourceRows = new Set();
  for (const r of existing) {
    if (r.schema_revision !== stage.schema_revision)
      throw conflict("STALE_TARGET_SCHEMA");
    const k = naturalKey(r.key_values, stage.natural_keys);
    if (k !== null) {
      const list = byKey.get(k) ?? [];
      list.push(r);
      byKey.set(k, list);
    }
  }
  for (const row of stage.rows_json) {
    if (
      !Number.isInteger(row.row) ||
      row.row < 1 ||
      row.row > 2001 ||
      sourceRows.has(row.row)
    )
      throw conflict("INVALID_STAGE_PLAN");
    sourceRows.add(row.row);
    const k = naturalKey(row.values, stage.natural_keys);
    if (k === null || seen.has(k)) throw conflict("INVALID_STAGE_PLAN");
    seen.add(k);
    const match = byKey.get(k) ?? [];
    if (row.action === "insert" && row.target === null) {
      if (match.length) throw conflict("TARGET_CHANGED");
    } else if (
      row.action === "update" &&
      stage.duplicate_strategy === "update" &&
      row.target
    ) {
      if (
        match.length !== 1 ||
        match[0].record_id !== row.target.id ||
        match[0].revision !== row.target.revision
      )
        throw conflict("TARGET_CHANGED");
    } else throw conflict("INVALID_STAGE_PLAN");
  }
}
export async function confirmImport(c, a, id, operation, input) {
  authorize(a, "studio.manage", true);
  if (!validTenant(id) || !["commit", "cancel"].includes(operation))
    throw bad();
  const { idempotencyKey, stageHash } = confirmationInput(input);
  const state = operation === "commit" ? "committed" : "cancelled";
  const previous = await outcome(c, a, id);
  if (previous) {
    if (
      previous.state !== state ||
      previous.idempotency_key !== idempotencyKey ||
      previous.stage_hash !== stageHash
    )
      throw conflict("STAGE_ALREADY_FINALIZED");
    return previous;
  }
  const used = (
    await c.query(
      "SELECT 1 FROM aulentis.import_outcomes WHERE institution_id=$1 AND idempotency_key=$2",
      [a.institutionId, idempotencyKey],
    )
  ).rowCount;
  if (used) throw conflict("IDEMPOTENCY_KEY_CONFLICT");
  const stage = await loadStage(c, a, id);
  if (stageFingerprint(stage) !== stageHash)
    throw conflict("STAGE_HASH_MISMATCH");
  let sourceMoney;
  if (operation === "commit") {
    const history = await mappingHistory(c, a, stage.receipt_id, stage.sha256);
    if (history.version !== stage.mapping_version)
      throw conflict("MAPPING_VERSION_CONFLICT");
    const mapping = history.items[0],
      schema = await studioRead(c, a, stage.entity_id, null);
    if (
      mapping.entity_id !== stage.entity_id ||
      mapping.schema_revision !== stage.schema_revision ||
      schema.activePublished !== stage.schema_revision
    )
      throw conflict("STALE_SCHEMA");
    validateNaturalKeys(
      schema.published.snapshot,
      mapping.configuration,
      stage.natural_keys,
    );
    for (const target of new Set(
      studioFields(schema.published.snapshot)
        .filter((f) => f.type === "relation")
        .map((f) => f.targetEntityId),
    )) {
      if (!(await studioRead(c, a, target, null)).activePublished)
        throw conflict("STALE_RELATION_SCHEMA");
    }
    const existing = (
      await c.query(
        `SELECT record_id,revision,schema_revision,(SELECT jsonb_object_agg(k,q.values_json->k) FROM unnest($3::text[]) AS keys(k)) AS key_values FROM (SELECT DISTINCT ON(record_id) record_id,revision,schema_revision,values_json,deleted FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 ORDER BY record_id,revision DESC) q WHERE NOT deleted LIMIT 10001`,
        [a.institutionId, stage.entity_id, stage.natural_keys],
      )
    ).rows;
    if (existing.length > 10000) throw conflict("STAGE_TARGET_LIMIT");
    validateCommitPlan(stage, existing);
    sourceMoney = moneyTotals(
      schema.published.snapshot,
      stage.rows_json.map((row) => row.values),
    );
  }
  // Session owns tenant lock and savepoint: journal, all writes and links commit together.
  let result;
  try {
    result = (
      await c.query(
        `INSERT INTO aulentis.import_outcomes(institution_id,stage_id,receipt_id,mapping_version,entity_id,schema_revision,stage_hash,idempotency_key,state,row_count,actor_subject) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING ${outcomeColumns}`,
        [
          a.institutionId,
          id,
          stage.receipt_id,
          stage.mapping_version,
          stage.entity_id,
          stage.schema_revision,
          stageHash,
          idempotencyKey,
          state,
          operation === "commit" ? stage.valid : 0,
          a.subject,
        ],
      )
    ).rows[0];
  } catch (e) {
    if (e.code === "P0704") throw conflict("IMPORT_OUTCOME_QUOTA");
    throw e;
  }
  if (operation === "commit") {
    await c.query(
      "INSERT INTO aulentis.import_reconciliations(institution_id,stage_id,source_count,skipped_count,source_money) VALUES($1,$2,$3,$4,$5)",
      [
        a.institutionId,
        id,
        stage.valid,
        stage.skipped,
        JSON.stringify(sourceMoney),
      ],
    );
    for (const row of stage.rows_json) {
      const record = row.target?.id ?? randomUUID(),
        revision = row.target?.revision ?? 0;
      const saved = await recordWrite(c, a, stage.entity_id, record, "save", {
        expectedRevision: revision,
        values: row.values,
      });
      if (
        saved.schema_revision !== stage.schema_revision ||
        !isDeepStrictEqual(saved.values_json, row.values)
      )
        throw conflict("CANONICAL_PLAN_CHANGED");
      await c.query(
        "INSERT INTO aulentis.import_record_links(institution_id,stage_id,entity_id,sheet,source_row,record_id,revision,previous_revision) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          a.institutionId,
          id,
          stage.entity_id,
          stage.sheet,
          row.row,
          record,
          saved.revision,
          revision,
        ],
      );
    }
  }
  return result;
}
