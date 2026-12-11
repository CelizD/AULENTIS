import { studioRead } from "./studio.mjs";
import { studioFields } from "../../domain/studio-records.mjs";
import { authorize, SecurityError, validTenant } from "./store.mjs";
const columns =
  "id,sha256,format,bytes,expanded_bytes,sheets,rows,columns,cells,created_at";
export async function importReceipt(c, a, summary) {
  authorize(a, "studio.manage", true);
  const existing = (
    await c.query(
      `SELECT ${columns} FROM aulentis.import_receipts WHERE institution_id=$1 AND sha256=$2`,
      [a.institutionId, summary.sha256],
    )
  ).rows[0];
  if (existing) return existing;
  try {
    return (
      await c.query(
        `INSERT INTO aulentis.import_receipts(institution_id,sha256,format,bytes,expanded_bytes,sheets,rows,columns,cells,actor_subject) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${columns}`,
        [
          a.institutionId,
          summary.sha256,
          summary.format,
          summary.bytes,
          summary.expandedBytes,
          summary.sheets,
          summary.rows,
          summary.columns,
          summary.cells,
          a.subject,
        ],
      )
    ).rows[0];
  } catch (e) {
    if (e.code === "P0701")
      throw new SecurityError(409, "IMPORT_RECEIPT_QUOTA");
    throw e;
  }
}
export async function readImportReceipt(c, a, id) {
  authorize(a, "studio.manage", true);
  if (!validTenant(id)) throw new SecurityError(400, "INVALID_IMPORT_RECEIPT");
  const receipt = (
    await c.query(
      `SELECT ${columns} FROM aulentis.import_receipts WHERE institution_id=$1 AND id=$2`,
      [a.institutionId, id],
    )
  ).rows[0];
  if (!receipt) throw new SecurityError(404, "NOT_FOUND");
  return receipt;
}

export async function mappingHistory(c, a, id, sha) {
  const receipt = await readImportReceipt(c, a, id);
  if (sha && receipt.sha256 !== sha)
    throw new SecurityError(409, "IMPORT_HASH_MISMATCH");
  const items = (
    await c.query(
      "SELECT version,entity_id,schema_revision,configuration,created_at FROM aulentis.import_mappings WHERE institution_id=$1 AND receipt_id=$2 ORDER BY version DESC",
      [a.institutionId, id],
    )
  ).rows;
  return { items, version: items[0]?.version ?? 0 };
}
export async function saveMapping(c, a, id, sha, mapping, preview = false) {
  const history = await mappingHistory(c, a, id, sha);
  if (history.version !== mapping.expectedVersion)
    throw new SecurityError(409, "MAPPING_VERSION_CONFLICT");
  const schema = await studioRead(c, a, mapping.entity, null);
  if (schema.activePublished !== mapping.schemaRevision)
    throw new SecurityError(409, "STALE_SCHEMA");
  const fields = studioFields(schema.published.snapshot);
  const compatible = {
    text: ["text", "enum", "relation"],
    integer: ["integer"],
    "decimal-dot": ["decimal", "money"],
    "decimal-comma": ["decimal", "money"],
    "date-iso": ["date"],
    "date-dmy": ["date"],
    "date-mdy": ["date"],
    "date-excel": ["date"],
    boolean: ["boolean"],
  };
  if (
    mapping.columns.some(
      (m) =>
        !compatible[m.mode]?.includes(
          fields.find((f) => f.key === m.field)?.type,
        ),
    )
  )
    throw new SecurityError(400, "INVALID_MAPPING_FIELD");
  if (preview) return { version: history.version };
  const configuration = {
    sheet: mapping.sheet,
    header: mapping.header,
    columns: mapping.columns,
  };
  return (
    await c.query(
      "INSERT INTO aulentis.import_mappings(institution_id,receipt_id,version,entity_id,schema_revision,configuration,actor_subject) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING version,entity_id,schema_revision,configuration,created_at",
      [
        a.institutionId,
        id,
        history.version + 1,
        mapping.entity,
        mapping.schemaRevision,
        JSON.stringify(configuration),
        a.subject,
      ],
    )
  ).rows[0];
}
