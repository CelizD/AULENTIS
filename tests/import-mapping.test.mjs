import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { inspectImport } from "../apps/api/import-ingest.mjs";
import {
  analyzeWorkbook,
  convertCell,
  parseMapping,
} from "../apps/api/import-mapping.mjs";
const ExcelJS = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
)("exceljs");
test("AT-F07.02 multi-sheet, duplicate headers, ambiguous date and decimal require explicit choice", async () => {
  const wb = new ExcelJS.Workbook();
  wb.properties.date1904 = true;
  wb.addWorksheet("Other").addRows([["other"], ["value"]]);
  wb.addWorksheet("Selected").addRows([
    ["Date", "Amount", " Amount ", "Serial"],
    ["03/04/2026", "12,34", "12.34", 0],
  ]);
  const book = { sheets: [], dateSystem: "1900" };
  inspectImport(
    Buffer.from(await wb.xlsx.writeBuffer()),
    "xlsx",
    undefined,
    book,
  );
  const a = analyzeWorkbook(book, 2, 1);
  assert.deepEqual(
    a.sheets.map((s) => s.name),
    ["Other", "Selected"],
  );
  assert.equal(a.dateSystem, "1904");
  assert.equal(a.columns[0].types[0], "date-order-required");
  assert.equal(a.columns[1].types[0], "decimal-separator-required");
  assert.equal(a.columns[1].duplicate, true);
  assert.equal(a.columns[2].duplicate, true);
  assert.equal(a.preview[0].values[0].converted, null);
  const config = parseMapping({
    sheet: 2,
    header: 1,
    entity: "11111111-1111-4111-8111-111111111111",
    schemaRevision: 2,
    expectedVersion: 0,
    columns: [
      { column: 1, field: "date", mode: "date-dmy" },
      { column: 2, field: "amount", mode: "decimal-comma" },
      { column: 4, field: "serial", mode: "date-excel" },
    ],
  });
  const mapped = analyzeWorkbook(book, 2, 1, config);
  assert.deepEqual(
    mapped.preview[0].values.map((v) => v.converted),
    ["2026-04-03", "12.34", null, "1904-01-01"],
  );
  assert.equal(
    convertCell("03/04/2026", "date-mdy", "text", "1900"),
    "2026-03-04",
  );
  assert.throws(() => convertCell("12,34", "decimal-dot", "text", "1900"));
  assert.throws(() => convertCell("60", "date-excel", "n", "1900"));
  assert.equal(convertCell("61", "date-excel", "n", "1900"), "1900-03-01");
  assert.throws(() => convertCell("31/02/2026", "date-dmy", "text", "1900"));
  assert.throws(() =>
    parseMapping({
      ...config,
      columns: [...config.columns, config.columns[0]],
    }),
  );
});
test("CSV header selection, exact values, bounded preview and unsupported syntax", () => {
  const book = { sheets: [], dateSystem: "1900" };
  inspectImport(
    Buffer.from(
      "title\nName,Date,Amount\n" +
        Array.from({ length: 15 }, () => 'Synthetic,03/04/2026,"12,34"').join(
          "\n",
        ),
    ),
    "csv",
    undefined,
    book,
  );
  const a = analyzeWorkbook(book, 1, 2);
  assert.equal(a.preview.length, 10);
  assert.equal(a.preview[0].row, 3);
  assert.equal(a.preview[0].values[2].raw, "12,34");
  assert.throws(() => analyzeWorkbook(book, 2, 1));
});
test("Institutional import UI uses only a pinned script and escaped catalog labels", async () => {
  const { renderImports, importScriptHash } =
    await import("../apps/api/import-ui.mjs");
  const { createHash } = await import("node:crypto");
  const { Script } = await import("node:vm");
  const html = renderImports("binding", [
    { entity_id: "test", name: "<img src=x onerror=alert(1)>" },
  ]);
  assert.ok(html.includes("&lt;img"));
  assert.ok(!html.includes("<img"));
  const script = html.match(/<script>([\s\S]+)<\/script>/)[1];
  assert.doesNotThrow(() => new Script(script));
  assert.equal(
    importScriptHash,
    "'sha256-" + createHash("sha256").update(script).digest("base64") + "'",
  );
  assert.ok(!script.includes("innerHTML"));
});
