import { SecurityError } from "@aulentis/database/security/store.mjs";
import {
  analyzeWorkbook,
  convertCell,
  parseMapping,
} from "./import-mapping.mjs";
/** @typedef {{mappingVersion:number,naturalKeys:string[],strategy:"reject"|"update"}} StageOptions */
/** @typedef {{row:number,values:Record<string,unknown>,errors:{row:number,column:number,field:string,code:string}[]}} SourceRow */
const invalid = () => new SecurityError(400, "INVALID_STAGE_OPTIONS");
/** @param {unknown} raw */
export function stageOptions(raw) {
  if (!raw || typeof raw !== "object") throw invalid();
  const o = /** @type {StageOptions} */ (raw);
  if (
    Object.keys(o).sort().join(",") !== "mappingVersion,naturalKeys,strategy" ||
    !Number.isInteger(o.mappingVersion) ||
    o.mappingVersion < 1 ||
    o.mappingVersion > 100 ||
    !["reject", "update"].includes(o.strategy) ||
    !Array.isArray(o.naturalKeys) ||
    o.naturalKeys.length < 1 ||
    o.naturalKeys.length > 4 ||
    o.naturalKeys.some(
      (k) => typeof k !== "string" || !/^[a-z][a-z0-9_]{0,63}$/.test(k),
    ) ||
    new Set(o.naturalKeys).size !== o.naturalKeys.length
  )
    throw invalid();
  return o;
}
/** @param {unknown} raw */
export function savedMapping(raw) {
  const m =
    /** @type {{version:number,entity_id:string,schema_revision:number,configuration:{sheet:number,header:number,columns:import("./import-mapping.mjs").ColumnMap[]}}} */ (
      raw
    );
  if (!m) throw new SecurityError(409, "MAPPING_REQUIRED");
  return parseMapping({
    ...m.configuration,
    entity: m.entity_id,
    schemaRevision: m.schema_revision,
    expectedVersion: m.version - 1,
  });
}
/** @param {import("./import-ingest.mjs").ImportWorkbook} book @param {import("./import-mapping.mjs").Mapping} mapping */
export function prepareStage(book, mapping) {
  // Recheck mapped source coordinates against the exact reuploaded file.
  analyzeWorkbook(book, mapping.sheet, mapping.header, mapping);
  const selected = book.sheets[mapping.sheet - 1];
  /** @type {SourceRow[]} */ const rows = [];
  let skipped = 0,
    bytes = 0;
  for (const [row, cells] of selected.rows) {
    if (row <= mapping.header) continue;
    if ([...cells.values()].every((c) => c.value === "")) {
      skipped++;
      continue;
    }
    /** @type {SourceRow} */ const item = { row, values: {}, errors: [] };
    for (const m of mapping.columns) {
      const cell = cells.get(m.column);
      if (!cell) continue;
      try {
        const value = convertCell(
          cell.value,
          m.mode,
          cell.type,
          book.dateSystem,
        );
        if (value !== null) item.values[m.field] = value;
      } catch {
        item.errors.push({
          row,
          column: m.column,
          field: m.field,
          code: "FORMAT_MISMATCH",
        });
      }
    }
    bytes += Buffer.byteLength(JSON.stringify(item)) + 1;
    if (bytes > 5_000_000) throw new SecurityError(413, "STAGE_LIMIT_EXCEEDED");
    rows.push(item);
  }
  if (!rows.length) throw new SecurityError(400, "EMPTY_STAGE");
  if (rows.length > 2000) throw new SecurityError(413, "STAGE_LIMIT_EXCEEDED");
  return { rows, skipped };
}
