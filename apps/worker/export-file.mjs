import ExcelJS from "exceljs";

const MAX_BYTES = 2 * 1024 * 1024;
/** @typedef {{key:string,type:string,currency?:string}} Field */
/** @typedef {{format:"csv"|"xlsx",locale:"es-MX"|"en-US",fields:Field[],rows:Record<string,unknown>[]}} ExportInput */

/** Neutralize formula prefixes after whitespace/control/Unicode normalization.
 * Excel text cells also use this literal representation so CSV re-saving cannot
 * turn an exported string into an executable formula.
 * @param {string} value */
export function literalText(value) {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value))
    throw new Error("INVALID_EXPORT_CELL");
  const probe = value.normalize("NFKC");
  return /^[\p{White_Space}\p{Cf}\p{Cc}]*[=+\-@]/u.test(probe) ||
    /^[\p{Cc}\p{Cf}]/u.test(probe)
    ? "'" + value
    : value;
}

/** @param {Field} field @param {unknown} value */
export function exportCell(field, value) {
  if (value === null || value === undefined) return "";
  switch (field.type) {
    case "integer":
      if (typeof value !== "number" || !Number.isSafeInteger(value))
        throw new Error("INVALID_EXPORT_CELL");
      return String(value);
    case "decimal":
      if (typeof value !== "string" || !/^-?(0|[1-9]\d*)(\.\d+)?$/.test(value))
        throw new Error("INVALID_EXPORT_CELL");
      return value;
    case "money": {
      if (
        !value ||
        typeof value !== "object" ||
        !("amountMinor" in value) ||
        !("currency" in value) ||
        value.currency !== field.currency ||
        typeof value.amountMinor !== "number" ||
        !Number.isSafeInteger(value.amountMinor)
      )
        throw new Error("INVALID_EXPORT_CELL");
      const amount = BigInt(value.amountMinor);
      const abs = amount < 0n ? -amount : amount;
      return (
        (amount < 0n ? "-" : "") +
        String(abs / 100n) +
        "." +
        String(abs % 100n).padStart(2, "0")
      );
    }
    case "boolean":
      if (typeof value !== "boolean") throw new Error("INVALID_EXPORT_CELL");
      return String(value);
    case "date":
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
        throw new Error("INVALID_EXPORT_CELL");
      return value;
    case "text":
    case "enum":
      if (typeof value !== "string") throw new Error("INVALID_EXPORT_CELL");
      return literalText(value);
    default:
      throw new Error("INVALID_EXPORT_CELL");
  }
}

/** @param {ExportInput} input */
export async function serializeExport(input) {
  const { format, locale, fields, rows } = input;
  if (
    !["csv", "xlsx"].includes(format) ||
    !["es-MX", "en-US"].includes(locale) ||
    fields.length < 1 ||
    fields.length > 40 ||
    rows.length > 100
  )
    throw new Error("EXPORT_LIMIT");
  // es-MX and en-US share the explicit canonical interchange policy: ISO dates,
  // dot decimals, no digit grouping, fixed units for money. Currency stays in the header.
  const headings = fields.map((f) =>
    literalText(f.key + (f.type === "money" ? " [" + f.currency + "]" : "")),
  );
  const matrix = [
    headings,
    ...rows.map((r) => fields.map((f) => exportCell(f, r[f.key]))),
  ];
  let artifact;
  if (format === "csv") {
    const csv =
      matrix
        .map((row) =>
          row.map((v) => '"' + v.replace(/"/g, '""') + '"').join(","),
        )
        .join("\r\n") + "\r\n";
    artifact = Buffer.from(csv, "utf8");
  } else {
    const book = new ExcelJS.Workbook();
    // Explicit string cells: no formula objects, numeric coercion, URLs or executable content.
    const sheet = book.addWorksheet(
      locale === "es-MX" ? "Registros" : "Records",
    );
    for (const row of matrix) sheet.addRow(row);
    artifact = Buffer.from(await book.xlsx.writeBuffer());
  }
  if (!artifact.length || artifact.length > MAX_BYTES)
    throw new Error("EXPORT_LIMIT");
  return artifact;
}
