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
