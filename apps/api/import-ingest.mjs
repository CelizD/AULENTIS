import { createHash } from "node:crypto";
import { mkdtemp, open, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, inflateRawSync } from "node:zlib";
import { SaxesParser } from "saxes";
import { SecurityError } from "@aulentis/database/security/store.mjs";
/** @typedef {{compressed:number,expanded:number,entry:number,entries:number,sheets:number,rows:number,columns:number,cells:number,cellChars:number}} Limits */
export const DEFAULT_LIMITS = Object.freeze({
  compressed: 3_000_000,
  expanded: 12_000_000,
  entry: 6_000_000,
  entries: 100,
  sheets: 10,
  rows: 2001,
  columns: 40,
  cells: 80040,
  cellChars: 2000,
});
/** @param {Partial<Limits>} [overrides] */
export function ingestLimits(overrides = {}) {
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  for (const [k, v] of Object.entries(limits)) {
    if (
      !Object.hasOwn(DEFAULT_LIMITS, k) ||
      !Number.isSafeInteger(v) ||
      v < 1 ||
      v > DEFAULT_LIMITS[/** @type {keyof Limits} */ (k)]
    )
      throw new Error("INVALID_INGEST_LIMIT");
  }
  return limits;
}
const invalid = () => new SecurityError(400, "INVALID_IMPORT_FILE");
const quota = () => new SecurityError(413, "IMPORT_LIMIT_EXCEEDED");
const unsupported = () => new SecurityError(415, "UNSUPPORTED_IMPORT");
const active = () => new SecurityError(400, "ACTIVE_CONTENT_REJECTED");
const decoder = new TextDecoder("utf-8", { fatal: true });
/** @param {Buffer} b */
function utf8(b) {
  try {
    return decoder.decode(b);
  } catch {
    throw invalid();
  }
}
/** @param {string} s */
function safeText(s) {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s)) throw invalid();
  // Reject spreadsheet formula-like cells except ordinary signed numeric literals.
  const trimmed = s.trimStart();
  if (
    /^[=+@-]/.test(trimmed) &&
    !/^[-+]?[0-9]+(?:[.,][0-9]+)?$/.test(trimmed.trimEnd())
  )
    throw active();
}
/** @typedef {{value:string,type:string}} ImportCell */
/** @typedef {{name:string,rows:Map<number,Map<number,ImportCell>>}} ImportSheet */
/** @typedef {{sheets:ImportSheet[],dateSystem:"1900"|"1904"}} ImportWorkbook */
/** @param {Buffer} b @param {Limits} l @param {ImportWorkbook} [capture] */
function csv(b, l, capture) {
  if (capture) capture.sheets.push({ name: "CSV", rows: new Map() });
  const text = utf8(b).replace(/^\uFEFF/, "");
  let rows = 0,
    cells = 0,
    cols = 0,
    maxColumns = 0,
    field = "",
    quoted = false,
    closed = false;
  /** @type {Map<number,ImportCell>} */
  let values = new Map();
  function endCell() {
    safeText(field);
    cols++;
    cells++;
    if (cols > l.columns || cells > l.cells) throw quota();
    if (capture) values.set(cols, { value: field, type: "text" });
    field = "";
    closed = false;
  }
  function endRow() {
    endCell();
    rows++;
    if (rows > l.rows) throw quota();
    maxColumns = Math.max(maxColumns, cols);
    if (capture) capture.sheets[0].rows.set(rows, values);
    values = new Map();
    cols = 0;
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else field += c;
    } else if (c === ",") endCell();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else if (closed) throw invalid();
    else if (c === '"') {
      if (field) throw invalid();
      quoted = true;
    } else field += c;
    if (field.length > l.cellChars) throw quota();
  }
  if (quoted) throw invalid();
  if (cols || field || closed) endRow();
  if (!rows) throw invalid();
  return {
    sheets: 1,
    rows,
    columns: maxColumns,
    cells,
    expandedBytes: b.length,
  };
}
/** @param {string} n */
function allowedPart(n) {
  return /^(?:\[Content_Types\]\.xml|_rels\/\.rels|xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|theme\/theme1\.xml|worksheets\/sheet[1-9][0-9]*\.xml)|docProps\/(?:app|core)\.xml|(?:_rels|xl|xl\/_rels|xl\/theme|xl\/worksheets|docProps)\/)$/u.test(
    n,
  );
}
/** @param {Buffer} b @param {number} start @param {number} length */
function checkExtra(b, start, length) {
  const end = start + length;
  for (let p = start; p < end; ) {
    if (p + 4 > end) throw invalid();
    const type = b.readUInt16LE(p),
      size = b.readUInt16LE(p + 2);
    if (![0x5455, 0x000a].includes(type) || p + 4 + size > end) throw invalid();
    p += 4 + size;
  }
}
/** @param {Buffer} b @param {Limits} l */
function zip(b, l) {
  // Strict standard ZIP, no Zip64, encryption, split archives, aliases or overlapping entries.
  if (b.length < 22 || b.readUInt32LE(0) !== 0x04034b50) throw invalid();
  const end = b.length - 22;
  if (
    b.readUInt32LE(end) !== 0x06054b50 ||
    b.readUInt16LE(end + 4) ||
    b.readUInt16LE(end + 6) ||
    b.readUInt16LE(end + 20)
  )
    throw invalid();
  const count = b.readUInt16LE(end + 10),
    size = b.readUInt32LE(end + 12),
    offset = b.readUInt32LE(end + 16);
  if (count !== b.readUInt16LE(end + 8) || !count || offset + size !== end)
    throw invalid();
  if (count > l.entries) throw quota();
  /** @type {Map<string,Buffer>} */ const parts = new Map();
  /** @type {[number,number][]} */ const ranges = [];
  let pos = offset,
    total = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || b.readUInt32LE(pos) !== 0x02014b50) throw invalid();
    const flags = b.readUInt16LE(pos + 8),
      method = b.readUInt16LE(pos + 10),
      crc = b.readUInt32LE(pos + 16),
      packed = b.readUInt32LE(pos + 20),
      unpacked = b.readUInt32LE(pos + 24);
    const n = b.readUInt16LE(pos + 28),
      extra = b.readUInt16LE(pos + 30),
      comment = b.readUInt16LE(pos + 32),
      disk = b.readUInt16LE(pos + 34),
      start = b.readUInt32LE(pos + 42);
    if (
      flags & ~0x080e ||
      disk ||
      ![0, 8].includes(method) ||
      pos + 46 + n + extra + comment > end ||
      !n ||
      n > 200
    )
      throw invalid();
    checkExtra(b, pos + 46 + n, extra);
    if (((b.readUInt32LE(pos + 38) >>> 16) & 0xf000) === 0xa000)
      throw invalid();
    const name = utf8(b.subarray(pos + 46, pos + 46 + n));
    if (!allowedPart(name) || parts.has(name)) throw active();
    pos += 46 + n + extra + comment;
    total += unpacked;
    if (total > l.expanded || unpacked > l.entry) throw quota();
    if (
      start + 30 > offset ||
      b.readUInt32LE(start) !== 0x04034b50 ||
      b.readUInt16LE(start + 6) !== flags ||
      b.readUInt16LE(start + 8) !== method
    )
      throw invalid();
    const ln = b.readUInt16LE(start + 26),
      le = b.readUInt16LE(start + 28),
      data = start + 30 + ln + le;
    if (
      ln !== n ||
      data + packed > offset ||
      utf8(b.subarray(start + 30, start + 30 + ln)) !== name
    )
      throw invalid();
    checkExtra(b, start + 30 + ln, le);
    let finish = data + packed;
    if (flags & 8) {
      if (finish + 4 <= offset && b.readUInt32LE(finish) === 0x08074b50)
        finish += 4;
      if (
        finish + 12 > offset ||
        b.readUInt32LE(finish) !== crc ||
        b.readUInt32LE(finish + 4) !== packed ||
        b.readUInt32LE(finish + 8) !== unpacked
      )
        throw invalid();
      finish += 12;
    } else if (
      b.readUInt32LE(start + 14) !== crc ||
      b.readUInt32LE(start + 18) !== packed ||
      b.readUInt32LE(start + 22) !== unpacked
    )
      throw invalid();
    ranges.push([start, finish]);
    const compressed = b.subarray(data, data + packed);
    let raw;
    try {
      raw =
        method === 0
          ? compressed
          : inflateRawSync(compressed, {
              maxOutputLength: Math.max(1, unpacked),
            });
    } catch {
      throw invalid();
    }
    if (
      raw.length !== unpacked ||
      crc32(raw) !== crc ||
      (name.endsWith("/") && raw.length)
    )
      throw invalid();
    parts.set(name, raw);
  }
  if (pos !== end) throw invalid();
  ranges.sort((a, b) => a[0] - b[0]);
  let prev = 0;
  for (const [start, finish] of ranges) {
    if (start !== prev) throw invalid();
    prev = finish;
  }
  if (prev !== offset) throw invalid();
  return { parts, total };
}
const spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
/** @param {string} address @param {Limits} l */
function coordinate(address, l) {
  const match = /^([A-Z]{1,3})([1-9][0-9]{0,6})$/.exec(address);
  if (!match) throw invalid();
  let col = 0;
  for (const c of match[1]) col = col * 26 + c.charCodeAt(0) - 64;
  const row = Number(match[2]);
  if (row > l.rows || col > l.columns) throw quota();
  return { row, col };
}
/** @param {Buffer} b @param {Limits} l @param {ImportWorkbook} [capture] */
function xlsx(b, l, capture) {
  const { parts, total } = zip(b, l);
  for (const n of [
    "[Content_Types].xml",
    "_rels/.rels",
    "xl/workbook.xml",
    "xl/_rels/workbook.xml.rels",
  ])
    if (!parts.has(n)) throw invalid();
  let sheets = 0,
    rows = 0,
    columns = 0,
    cells = 0,
    shared = 0,
    declaredSheets = 0;
  /** @type {Map<string,string>} */ const sheetRelations = new Map();
  /** @type {Set<string>} */ const sheetIds = new Set();
  /** @type {Set<string>} */ const worksheetParts = new Set();
  /** @type {Map<string,string>} */ const sheetNames = new Map();
  /** @type {Map<string,ImportSheet>} */ const capturedSheets = new Map();
  /** @type {ImportCell[]} */ const strings = [];
  let workbookLinked = false;
  /** @type {number[]} */ const sharedRefs = [];
  for (const [name, raw] of parts) {
    if (name.endsWith("/")) continue;
    const worksheet = /^xl\/worksheets\/sheet[1-9][0-9]*\.xml$/.test(name);
    /** @type {ImportSheet} */ const sheetData = { name: "", rows: new Map() };
    let depth = 0,
      nodes = 0,
      root = "",
      sheetRows = 0,
      lastRow = 0,
      lastCol = 0,
      cellDepth = 0,
      cellText = "",
      cellType = "",
      stringDepth = 0,
      stringText = "",
      complexString = false,
      complexCell = false;
    /** @type {string[]} */ const parents = [];
    const p = new SaxesParser({ xmlns: true });
    p.on("processinginstruction", () => {
      throw active();
    });
    p.on("error", () => {
      throw invalid();
    });
    p.on("doctype", () => {
      throw active();
    });
    p.on("opentag", (tag) => {
      depth++;
      nodes++;
      if (depth > 64 || nodes > 300000) throw quota();
      const local = tag.local,
        attr = /** @param {string} key */ (key) =>
          tag.attributes[key]?.value ?? "";
      const parent = parents.at(-1);
      parents.push(local);
      if (depth === 1) {
        root = local;
        if (
          (worksheet ||
            name === "xl/workbook.xml" ||
            name === "xl/sharedStrings.xml") &&
          tag.uri !== spreadsheet
        )
          throw invalid();
        if (
          name.endsWith(".rels") &&
          (local !== "Relationships" ||
            tag.uri !==
              "http://schemas.openxmlformats.org/package/2006/relationships")
        )
          throw invalid();
        if (
          name === "[Content_Types].xml" &&
          (local !== "Types" ||
            tag.uri !==
              "http://schemas.openxmlformats.org/package/2006/content-types")
        )
          throw invalid();
      }
      if (
        [
          "f",
          "definedName",
          "externalReference",
          "externalReferences",
          "oleObject",
          "oleObjects",
          "ddeLink",
          "connection",
          "hyperlink",
          "hyperlinks",
          "drawing",
          "legacyDrawing",
        ].includes(local) ||
        (local === "extLst" && name !== "xl/styles.xml")
      )
        throw active();
      if (local === "Relationship") {
        const target = attr("Target"),
          type = attr("Type");
        if (
          attr("TargetMode") ||
          !target ||
          /[:\\%?#]/.test(target) ||
          target.split("/").some((x) => x === ".." || x === ".") ||
          !/\/(?:worksheet|workbook|officeDocument|styles|sharedStrings|theme|core-properties|extended-properties)$/.test(
            type,
          )
        )
          throw active();
        const resolved = target.startsWith("/")
          ? target.slice(1)
          : name === "xl/_rels/workbook.xml.rels"
            ? "xl/" + target
            : target;
        if (!parts.has(resolved)) throw invalid();
        if (
          name === "xl/_rels/workbook.xml.rels" &&
          type.endsWith("/worksheet")
        ) {
          const id = attr("Id");
          if (
            !id ||
            sheetRelations.has(id) ||
            !/^xl\/worksheets\/sheet[1-9][0-9]*\.xml$/.test(resolved)
          )
            throw invalid();
          sheetRelations.set(id, resolved);
        }
        if (name === "_rels/.rels" && type.endsWith("/officeDocument")) {
          if (workbookLinked || resolved !== "xl/workbook.xml") throw invalid();
          workbookLinked = true;
        }
      }
      if (local === "Override" || local === "Default") {
        const type = attr("ContentType");
        if (
          !(
            local === "Default" &&
            attr("Extension") === "vml" &&
            type === "application/vnd.openxmlformats-officedocument.vmlDrawing"
          ) &&
          !/^(?:application\/(?:xml|vnd\.openxmlformats-package\.(?:relationships\+xml|core-properties\+xml)|vnd\.openxmlformats-officedocument\.(?:spreadsheetml\.(?:sheet\.main\+xml|worksheet\+xml|styles\+xml|sharedStrings\+xml)|theme\+xml|extended-properties\+xml)))$/.test(
            type,
          )
        )
          throw active();
        if (
          local === "Override" &&
          !parts.has(attr("PartName").replace(/^\//, ""))
        )
          throw invalid();
      }
      if (capture && name === "xl/workbook.xml" && local === "workbookPr") {
        const date1904 = attr("date1904");
        if (!["", "0", "1", "false", "true"].includes(date1904))
          throw invalid();
        capture.dateSystem = ["1", "true"].includes(date1904) ? "1904" : "1900";
      }
      if (name === "xl/workbook.xml" && local === "sheet") {
        if (++declaredSheets > l.sheets) throw quota();
        const id = Object.values(tag.attributes).find(
          (a) =>
            a.local === "id" &&
            a.uri ===
              "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
        )?.value;
        if (!id || sheetIds.has(id) || tag.uri !== spreadsheet) throw invalid();
        sheetIds.add(id);
        if (capture) {
          const label = attr("name");
          if (!label || label.length > 31) throw invalid();
          safeText(label);
          sheetNames.set(id, label);
        }
      }
      if (capture && worksheet && local === "mergeCell")
        throw new SecurityError(400, "UNSUPPORTED_MERGED_CELLS");
      if (worksheet && local === "dimension") {
        for (const a of attr("ref").split(":")) coordinate(a, l);
      }
      if (worksheet && local === "row") {
        if (tag.uri !== spreadsheet || parent !== "sheetData") throw invalid();
        const n = Number(attr("r"));
        if (!Number.isInteger(n) || n <= lastRow) throw invalid();
        if (n > l.rows) throw quota();
        lastRow = n;
        if (capture) sheetData.rows.set(n, new Map());
        lastCol = 0;
        sheetRows++;
        rows++;
        if (rows > l.rows * l.sheets) throw quota();
      }
      if (worksheet && local === "c") {
        if (tag.uri !== spreadsheet || cellDepth || parent !== "row")
          throw invalid();
        const loc = coordinate(attr("r"), l);
        if (loc.row !== lastRow || loc.col <= lastCol) throw invalid();
        lastCol = loc.col;
        columns = Math.max(columns, loc.col);
        cells++;
        if (cells > l.cells) throw quota();
        cellDepth = depth;
        cellText = "";
        cellType = attr("t");
        complexCell = false;
      }
      if (name === "xl/sharedStrings.xml" && local === "si") {
        if (++shared > l.cells) throw quota();
        stringDepth = depth;
        stringText = "";
        complexString = false;
      }
      if (stringDepth && ["r", "rPh", "phoneticPr"].includes(local))
        complexString = true;
      if (cellDepth && ["r", "rPh", "phoneticPr"].includes(local))
        complexCell = true;
    });
    /** @param {string} value */
    const text = (value) => {
      if (cellDepth) {
        cellText += value;
        if (cellText.length > l.cellChars) throw quota();
      }
      if (stringDepth) {
        stringText += value;
        if (stringText.length > l.cellChars) throw quota();
      }
    };
    p.on("text", text);
    p.on("cdata", text);
    p.on("closetag", () => {
      if (depth === cellDepth) {
        safeText(cellText);
        if (cellType === "s") {
          const index = cellText.trim();
          if (!/^(0|[1-9][0-9]{0,5})$/.test(index)) throw invalid();
          sharedRefs.push(Number(index));
        }
        if (capture)
          sheetData.rows.get(lastRow)?.set(lastCol, {
            value: cellText,
            type: complexCell ? "complex" : cellType || "n",
          });
        cellDepth = 0;
      }
      if (depth === stringDepth) {
        safeText(stringText);
        if (capture)
          strings.push({
            value: stringText,
            type: complexString ? "complex" : "text",
          });
        stringDepth = 0;
      }
      parents.pop();
      depth--;
    });
    try {
      p.write(utf8(raw)).close();
    } catch (e) {
      if (e instanceof SecurityError) throw e;
      throw invalid();
    }
    if (worksheet) {
      if (root !== "worksheet" || !sheetRows) throw invalid();
      if (++sheets > l.sheets) throw quota();
      worksheetParts.add(name);
      if (capture) capturedSheets.set(name, sheetData);
    } else if (name === "xl/workbook.xml" && root !== "workbook")
      throw invalid();
  }
  if (
    sharedRefs.some((i) => i >= shared) ||
    !workbookLinked ||
    !sheets ||
    sheets !== declaredSheets ||
    sheetRelations.size !== sheets ||
    new Set(sheetRelations.values()).size !== sheets ||
    [...sheetIds].some(
      (id) => !worksheetParts.has(sheetRelations.get(id) ?? ""),
    )
  )
    throw invalid();
  if (capture)
    for (const [id, label] of sheetNames) {
      const sheet = capturedSheets.get(sheetRelations.get(id) ?? "");
      if (!sheet) throw invalid();
      sheet.name = label;
      for (const row of sheet.rows.values())
        for (const cell of row.values()) {
          if (cell.type === "s") {
            const sharedCell = strings[Number(cell.value.trim())];
            cell.value = sharedCell.value;
            cell.type = sharedCell.type;
          } else if (["inlineStr", "str"].includes(cell.type))
            cell.type = "text";
        }
      capture.sheets.push(sheet);
    }
  return { sheets, rows, columns, cells, expandedBytes: total };
}
/** @param {string} filename @param {string} mime */
export function importFormat(filename, mime) {
  if (!/^[^/\\\u0000-\u001f\u007f]{1,200}\.(csv|xlsx)$/i.test(filename))
    throw unsupported();
  const ext = filename.toLowerCase().endsWith(".csv") ? "csv" : "xlsx";
  if (
    mime !==
    (ext === "csv"
      ? "text/csv"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
  )
    throw unsupported();
  return ext;
}
/** @param {Buffer} bytes @param {"csv"|"xlsx"} format @param {Limits} [limits] @param {ImportWorkbook} [capture] */
export function inspectImport(bytes, format, limits = DEFAULT_LIMITS, capture) {
  if (!bytes.length) throw invalid();
  if (bytes.length > limits.compressed) throw quota();
  if (bytes.subarray(0, 8).equals(Buffer.from("d0cf11e0a1b11ae1", "hex")))
    throw unsupported(); // encrypted OLE or legacy XLS
  if (
    format === "csv" &&
    bytes.length >= 4 &&
    [0x04034b50, 0x06054b50, 0x08074b50].includes(bytes.readUInt32LE(0))
  )
    throw unsupported();
  return {
    format,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
    ...(format === "csv"
      ? csv(bytes, limits, capture)
      : xlsx(bytes, limits, capture)),
  };
}
let inFlight = 0;
/** @param {import("node:http").IncomingMessage} req @param {"csv"|"xlsx"} format @param {Limits} [limits] @param {ImportWorkbook} [capture] */
export async function quarantineImport(
  req,
  format,
  limits = DEFAULT_LIMITS,
  capture,
) {
  if (inFlight >= 2) throw new SecurityError(429, "IMPORT_BUSY");
  if (
    req.headers["content-encoding"] &&
    req.headers["content-encoding"] !== "identity"
  )
    throw unsupported();
  const length = req.headers["content-length"];
  if (length && (!/^\d+$/.test(length) || Number(length) > limits.compressed))
    throw quota();
  inFlight++;
  /** @type {string|undefined} */ let dir;
  try {
    dir = await mkdtemp(join(tmpdir(), "aul-ingest-"));
    const file = join(dir, "payload");
    const handle = await open(file, "wx", 0o600);
    let size = 0;
    const hash = createHash("sha256");
    const timeout = setTimeout(() => req.destroy(), 10000);
    try {
      for await (const chunk of req) {
        const b = Buffer.from(chunk);
        size += b.length;
        if (size > limits.compressed) throw quota();
        hash.update(b);
        await handle.writeFile(b);
      }
    } finally {
      clearTimeout(timeout);
      await handle.close();
    }
    const result = inspectImport(await readFile(file), format, limits, capture);
    if (result.sha256 !== hash.digest("hex")) throw invalid();
    return result;
  } finally {
    try {
      if (dir) await rm(dir, { recursive: true, force: true });
    } finally {
      inFlight--;
    }
  }
}
