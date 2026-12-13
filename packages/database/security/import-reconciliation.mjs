import { isDeepStrictEqual } from "node:util";
import { authorize, SecurityError, validTenant } from "./store.mjs";
import { confirmationInput, readOutcome } from "./import-confirm.mjs";
import { studioRead } from "./studio.mjs";
import { recordWrite } from "./studio-records.mjs";
import { studioFields } from "../../domain/studio-records.mjs";
import { moneyAdjustment, moneyTotals } from "./import-money.mjs";

const conflict = (code) => new SecurityError(409, code);

async function reversal(c, a, id) {
  return (
    await c.query(
      "SELECT stage_id,idempotency_key,created_at FROM aulentis.import_reversals WHERE institution_id=$1 AND stage_id=$2",
      [a.institutionId, id],
    )
  ).rows[0];
}

async function links(c, a, outcome) {
  return (
    await c.query(
      `SELECT l.sheet,l.source_row,l.record_id,l.revision,l.previous_revision,
      imported.values_json AS imported_values, imported.deleted AS imported_deleted,
      imported.schema_revision AS imported_schema, previous.values_json AS previous_values,
      previous.deleted AS previous_deleted,previous.schema_revision AS previous_schema,
      latest.revision AS current_revision,latest.deleted AS current_deleted
      FROM aulentis.import_record_links l
      JOIN aulentis.studio_record_revisions imported ON imported.institution_id=l.institution_id AND imported.entity_id=l.entity_id AND imported.record_id=l.record_id AND imported.revision=l.revision
      LEFT JOIN aulentis.studio_record_revisions previous ON previous.institution_id=l.institution_id AND previous.entity_id=l.entity_id AND previous.record_id=l.record_id AND previous.revision=l.previous_revision
      JOIN LATERAL (SELECT revision,deleted FROM aulentis.studio_record_revisions r WHERE r.institution_id=l.institution_id AND r.entity_id=l.entity_id AND r.record_id=l.record_id ORDER BY revision DESC LIMIT 1) latest ON true
      WHERE l.institution_id=$1 AND l.stage_id=$2 ORDER BY l.source_row`,
      [a.institutionId, outcome.stage_id],
    )
  ).rows;
}

export function checkLinks(outcome, rows) {
  if (
    rows.length !== outcome.row_count ||
    rows.some(
      (row) =>
        row.imported_deleted ||
        row.imported_schema !== outcome.schema_revision ||
        (row.previous_revision > 0 &&
          (!row.previous_values ||
            row.previous_deleted ||
            row.previous_schema !== outcome.schema_revision)),
    )
  )
    throw conflict("IMPORT_LINKS_INCONSISTENT");
}

export function checkReversal(outcome, rows, activePublished) {
  checkLinks(outcome, rows);
  if (
    outcome.state !== "committed" ||
    activePublished !== outcome.schema_revision
  )
    throw conflict("ROLLBACK_SCHEMA_CHANGED");
  if (
    rows.some(
      (row) =>
        row.current_deleted ||
        row.current_revision !== row.revision ||
        row.revision >= 10000,
    )
  )
    throw conflict("ROLLBACK_TARGET_CHANGED");
}

export async function importReport(c, a, id) {
  authorize(a, "studio.manage", true);
  const outcome = await readOutcome(c, a, id);
  const reversed = await reversal(c, a, id);
  const rows = await links(c, a, outcome);
  checkLinks(outcome, rows);
  const source = (
    await c.query(
      "SELECT source_count,skipped_count,source_money FROM aulentis.import_reconciliations WHERE institution_id=$1 AND stage_id=$2",
      [a.institutionId, id],
    )
  ).rows[0];
  const { snapshot } = await studioRead(
    c,
    a,
    outcome.entity_id,
    String(outcome.schema_revision),
  );
  const current = await studioRead(c, a, outcome.entity_id, null);
  const targetMoney = moneyTotals(
    snapshot,
    rows.map((r) => r.imported_values),
  );
  const priorMoney = moneyTotals(
    snapshot,
    rows.map((r) => r.previous_values),
  );
  const changed = rows.filter(
    (r) => r.current_revision !== r.revision || r.current_deleted,
  ).length;
  const verified =
    !!source &&
    source.source_count === rows.length &&
    isDeepStrictEqual(source.source_money, targetMoney);
  let candidate = false;
  try {
    checkReversal(outcome, rows, current.activePublished);
    candidate = !reversed && (!source || verified);
  } catch (error) {
    if (!(error instanceof SecurityError)) throw error;
  }
  return {
    stage_id: id,
    receipt_id: outcome.receipt_id,
    stage_hash: outcome.stage_hash,
    entity_id: outcome.entity_id,
    schema_revision: outcome.schema_revision,
    mapping_version: outcome.mapping_version,
    state: reversed ? "reversed" : outcome.state,
    committed_at: outcome.created_at,
    reversed_at: reversed?.created_at ?? null,
    reconciliation:
      outcome.state === "cancelled"
        ? "not_applicable"
        : !source
          ? "legacy_source_unavailable"
          : verified
            ? "matched"
            : "mismatch",
    counts: {
      source: source?.source_count ?? null,
      skipped: source?.skipped_count ?? null,
      errors: source ? 0 : null,
      linked: rows.length,
      inserted: rows.filter((r) => !r.previous_revision).length,
      updated: rows.filter((r) => r.previous_revision > 0).length,
      changedSinceCommit: changed,
    },
    money: {
      source: source?.source_money ?? null,
      committed: targetMoney,
      previous: priorMoney,
      adjustment: moneyAdjustment(targetMoney, priorMoney),
    },
    rollbackCandidate: candidate,
    links: rows.map((r) => ({
      sheet: r.sheet,
      row: r.source_row,
      record_id: r.record_id,
      action: r.previous_revision ? "update" : "insert",
      previous_revision: r.previous_revision,
      committed_revision: r.revision,
      current_revision: r.current_revision,
      current_deleted: r.current_deleted,
      reversal_revision: reversed ? r.revision + 1 : null,
    })),
  };
}

export async function rollbackImport(c, a, id, input) {
  authorize(a, "studio.manage", true);
  const { stageHash, idempotencyKey } = confirmationInput(input);
  const outcome = await readOutcome(c, a, id);
  if (outcome.stage_hash !== stageHash) throw conflict("STAGE_HASH_MISMATCH");
  if (outcome.state !== "committed") throw conflict("STAGE_NOT_COMMITTED");
  const prior = await reversal(c, a, id);
  if (prior) {
    if (prior.idempotency_key !== idempotencyKey)
      throw conflict("IMPORT_ALREADY_REVERSED");
    return { ...prior, row_count: outcome.row_count };
  }
  const used = await c.query(
    "SELECT 1 FROM aulentis.import_reversals WHERE institution_id=$1 AND idempotency_key=$2",
    [a.institutionId, idempotencyKey],
  );
  if (used.rowCount) throw conflict("IDEMPOTENCY_KEY_CONFLICT");
  const current = await studioRead(c, a, outcome.entity_id, null);
  const rows = await links(c, a, outcome);
  checkReversal(outcome, rows, current.activePublished);
  // Restored relations must also point to currently published entities, not
  // merely a historical schema. The writer validates the referenced record.
  const targets = new Set(
    studioFields(current.published.snapshot)
      .filter(
        (field) =>
          field.type === "relation" &&
          rows.some((row) => row.previous_values?.[field.key]),
      )
      .map((field) => field.targetEntityId),
  );
  for (const target of targets) {
    if (!(await studioRead(c, a, target, null)).activePublished)
      throw conflict("ROLLBACK_RELATION_SCHEMA_CHANGED");
  }
  const report = await importReport(c, a, id);
  if (report.reconciliation === "mismatch")
    throw conflict("IMPORT_RECONCILIATION_MISMATCH");
  const result = (
    await c.query(
      "INSERT INTO aulentis.import_reversals(institution_id,stage_id,idempotency_key,actor_subject) VALUES($1,$2,$3,$4) RETURNING stage_id,idempotency_key,created_at",
      [a.institutionId, id, idempotencyKey, a.subject],
    )
  ).rows[0];
  // Restore updates before deleting inserts; the standard writer checks inbound references,
  // historical values, validation, authorization and quotas. Entire operation shares the savepoint.
  for (const row of [...rows].sort(
    (left, right) =>
      Number(right.previous_revision > 0) - Number(left.previous_revision > 0),
  )) {
    const restored = row.previous_revision > 0;
    let saved;
    try {
      saved = await recordWrite(
        c,
        a,
        outcome.entity_id,
        row.record_id,
        restored ? "save" : "delete",
        {
          expectedRevision: row.revision,
          ...(restored ? { values: row.previous_values } : {}),
        },
      );
    } catch (error) {
      if (
        error instanceof SecurityError &&
        [400, 404, 409].includes(error.status)
      )
        throw conflict("ROLLBACK_UNSAFE");
      throw error;
    }
    if (
      saved.deleted !== !restored ||
      saved.schema_revision !== outcome.schema_revision ||
      !isDeepStrictEqual(
        saved.values_json,
        restored ? row.previous_values : row.imported_values,
      )
    )
      throw conflict("ROLLBACK_VALUES_CHANGED");
  }
  return { ...result, row_count: outcome.row_count };
}

export async function importHistory(c, a, after) {
  authorize(a, "studio.manage", true);
  if (after !== null && !validTenant(after))
    throw new SecurityError(400, "INVALID_IMPORT_CURSOR");
  if (after !== null) await readOutcome(c, a, after);
  const items = (
    await c.query(
      `SELECT o.stage_id,o.receipt_id,o.entity_id,o.schema_revision,o.row_count,o.created_at,
    CASE WHEN r.stage_id IS NULL THEN o.state ELSE 'reversed' END AS state,r.created_at AS reversed_at
    FROM aulentis.import_outcomes o LEFT JOIN aulentis.import_reversals r USING(institution_id,stage_id)
    WHERE o.institution_id=$1 AND ($2::uuid IS NULL OR (o.created_at,o.stage_id) <
      (SELECT p.created_at,p.stage_id FROM aulentis.import_outcomes p WHERE p.institution_id=$1 AND p.stage_id=$2))
    ORDER BY o.created_at DESC,o.stage_id DESC LIMIT 51`,
      [a.institutionId, after],
    )
  ).rows;
  return {
    items: items.slice(0, 50),
    nextAfter: items.length > 50 ? items[49].stage_id : null,
  };
}
