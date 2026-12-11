import { SecurityError } from "@aulentis/database/security/store.mjs";
/** @typedef {import("./import-ingest.mjs").ImportWorkbook} Workbook */
/** @typedef {{column:number,field:string,mode:string}} ColumnMap */
/** @typedef {{sheet:number,header:number,entity:string,schemaRevision:number,expectedVersion:number,columns:ColumnMap[]}} Mapping */
const bad = () => new SecurityError(400, "INVALID_IMPORT_MAPPING");
const modes = [
  "text",
  "integer",
  "decimal-dot",
  "decimal-comma",
  "date-iso",
  "date-dmy",
  "date-mdy",
  "date-excel",
  "boolean",
];
/** @param {unknown} raw */
export function parseMapping(raw) {
  if (!raw || typeof raw !== "object") throw bad();
  const m = /** @type {Mapping} */ (raw);
  if (
    Object.keys(m).sort().join(",") !==
      "columns,entity,expectedVersion,header,schemaRevision,sheet" ||
    !Number.isInteger(m.sheet) ||
    m.sheet < 1 ||
    m.sheet > 10 ||
    !Number.isInteger(m.header) ||
    m.header < 1 ||
    m.header > 2001 ||
    !/^[a-f0-9-]{36}$/.test(m.entity) ||
    !Number.isInteger(m.schemaRevision) ||
    m.schemaRevision < 1 ||
    m.schemaRevision > 1000 ||
    !Number.isInteger(m.expectedVersion) ||
    m.expectedVersion < 0 ||
    m.expectedVersion >= 100 ||
    !Array.isArray(m.columns) ||
    !m.columns.length ||
    m.columns.length > 40
  )
    throw bad();
  const used = new Set(),
    fields = new Set();
  for (const c of m.columns) {
    if (
      !c ||
      Object.keys(c).sort().join(",") !== "column,field,mode" ||
      !Number.isInteger(c.column) ||
      c.column < 1 ||
      c.column > 40 ||
      typeof c.field !== "string" ||
      !/^[a-z][a-z0-9_]{0,63}$/.test(c.field) ||
      !modes.includes(c.mode) ||
      used.has(c.column) ||
      fields.has(c.field)
    )
      throw bad();
    used.add(c.column);
    fields.add(c.field);
  }
  return m;
}
/** @param {string} text @param {string} mode @param {string} type @param {string} dateSystem */
export function convertCell(text, mode, type, dateSystem) {
  if (!["text", "n", "b", "d"].includes(type)) throw bad();
  if (text === "") return null;
  const v = text.trim();
  if (mode === "text") return text;
  if (type === "b" && mode !== "boolean") throw bad();
  if (mode === "boolean") {
    if (type === "b" && ["0", "1"].includes(v)) return v === "1";
    if (type === "text" && ["true", "false"].includes(v)) return v === "true";
    throw bad();
  }
  if (mode === "integer") {
    if (!/^[+-]?\d{1,15}$/.test(v) || !Number.isSafeInteger(Number(v)))
      throw bad();
    return Number(v);
  }
  if (mode === "decimal-dot" || mode === "decimal-comma") {
    const separator = type === "n" || mode === "decimal-dot" ? "." : ",";
    const normalized = separator === "," ? v.replace(",", ".") : v;
    if (
      (separator === "," && v.includes(".")) ||
      !/^[+-]?\d{1,15}(?:\.\d{1,6})?$/.test(normalized)
    )
      throw bad();
    return normalized.replace(/^\+/, "");
  }
  if (mode === "date-excel") {
    if (type !== "n" || !/^\d{1,7}$/.test(v)) throw bad();
    const serial = Number(v);
    if (dateSystem === "1900" && (serial === 0 || serial === 60)) throw bad();
    const base = Date.UTC(
      dateSystem === "1904" ? 1904 : 1899,
      dateSystem === "1904" ? 0 : 11,
      dateSystem === "1904" ? 1 : 31,
    );
    const date = new Date(
      base +
        (serial - (dateSystem === "1900" && serial > 60 ? 1 : 0)) * 86400000,
    );
    const iso = date.toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw bad();
    return iso;
  }
  if (!["date-iso", "date-dmy", "date-mdy"].includes(mode)) throw bad();
  const parts =
    mode === "date-iso"
      ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
      : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  if (!parts) throw bad();
  const [year, month, day] =
    mode === "date-iso"
      ? parts.slice(1)
      : [
          parts[3],
          parts[mode === "date-dmy" ? 2 : 1],
          parts[mode === "date-dmy" ? 1 : 2],
        ];
  const iso = year + "-" + month.padStart(2, "0") + "-" + day.padStart(2, "0");
  const date = new Date(iso + "T00:00:00Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== iso
  )
    throw bad();
  return iso;
}
/** @param {Workbook} book @param {number} sheet @param {number} header @param {Mapping} [mapping] */
export function analyzeWorkbook(book, sheet, header, mapping) {
  const selected = book.sheets[sheet - 1];
  if (!selected || !Number.isInteger(header) || !selected.rows.has(header))
    throw bad();
  const headers = selected.rows.get(header);
  const width = Math.max(
    0,
    ...Array.from(selected.rows.values(), (r) => Math.max(0, ...r.keys())),
  );
  const seen = new Map();
  const columns = Array.from({ length: width }, (_, i) => {
    const column = i + 1,
      name = headers?.get(column)?.value ?? "";
    const normalized = ["text", "n"].includes(headers?.get(column)?.type ?? "")
      ? name.normalize("NFKC").trim().toLowerCase()
      : "";
    if (normalized) seen.set(normalized, (seen.get(normalized) ?? 0) + 1);
    const types = new Set();
    for (const [row, cells] of selected.rows) {
      if (row <= header) continue;
      const cell = cells.get(column);
      if (!cell?.value) continue;
      const value = cell.value.trim();
      types.add(
        !["text", "n", "b", "d"].includes(cell.type)
          ? "unsupported"
          : cell.type === "n"
            ? "excel-number"
            : cell.type === "b"
              ? "boolean"
              : /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value)
                ? "date-order-required"
                : /^[+-]?\d+[.,]\d+$/.test(value)
                  ? "decimal-separator-required"
                  : /^\d+$/.test(value)
                    ? "integer-text"
                    : cell.type === "d" || /^\d{4}-\d{2}-\d{2}$/.test(value)
                      ? "date-iso"
                      : "text",
      );
    }
    return { column, name, normalized, types: [...types] };
  }).map(({ normalized, ...c }) => ({
    ...c,
    duplicate: !!normalized && seen.get(normalized) > 1,
    missing: !normalized,
  }));
  if (
    mapping &&
    mapping.columns.some(
      (c) => !columns[c.column - 1] || columns[c.column - 1].missing,
    )
  )
    throw bad();
  /** @type {{row:number,column:number,code:string}[]} */ const diagnostics =
    [];
  let errorCount = 0;
  /** @param {number} r @param {number} c @param {string} code */
  const issue = (r, c, code) => {
    errorCount++;
    if (diagnostics.length < 100) diagnostics.push({ row: r, column: c, code });
  };
  for (const c of columns) {
    if (c.duplicate) issue(header, c.column, "DUPLICATE_HEADER");
    if (c.missing) issue(header, c.column, "EMPTY_HEADER");
  }
  const preview = [];
  for (const [row, cells] of selected.rows) {
    if (row <= header) continue;
    const values = [];
    for (const col of columns) {
      const cell = cells.get(col.column);
      const value = cell?.value ?? "";
      const map = mapping?.columns.find((c) => c.column === col.column);
      let converted = null;
      if (map && cell) {
        try {
          converted = convertCell(value, map.mode, cell.type, book.dateSystem);
        } catch {
          issue(row, col.column, "FORMAT_MISMATCH");
        }
      } else if (cell && !["text", "n", "b", "d"].includes(cell.type))
        issue(row, col.column, "UNSUPPORTED_CELL");
      if (preview.length < 10)
        values.push({
          column: col.column,
          raw: value.slice(0, 200),
          converted:
            typeof converted === "string" ? converted.slice(0, 200) : converted,
        });
    }
    if (preview.length < 10) preview.push({ row, values });
  }
  return {
    sheets: book.sheets.map((s, i) => ({
      index: i + 1,
      name: s.name,
      rows: s.rows.size,
    })),
    dateSystem: book.dateSystem,
    sheet,
    header,
    columns,
    preview,
    diagnostics,
    errorCount,
  };
}
