import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  exportCell,
  literalText,
  serializeExport,
} from "../apps/worker/export-file.mjs";
import { exportRequest } from "../packages/database/security/export-jobs.mjs";
import { inspectImport } from "../apps/api/import-ingest.mjs";
const ExcelJS = createRequire(
  new URL("../apps/worker/package.json", import.meta.url),
)("exceljs");
const id = "11111111-1111-4111-8111-111111111111";
const request = {
  entityId: id,
  idempotencyKey: id,
  format: "csv",
  locale: "es-MX",
};

test("F07.06 request validation, explicit formats, bounded filters and fields", () => {
  assert.deepEqual(exportRequest(request).filter, {
    q: "",
    field: "",
    value: "",
  });
  for (const input of [
    { ...request, format: "xlsm" },
    { ...request, locale: "auto" },
    { ...request, tenantId: id },
    { ...request, fields: ["secret", "secret"] },
    { ...request, fields: ["bad-field"] },
    { ...request, filter: { field: "", value: "x" } },
    { ...request, filter: { q: "x".repeat(101) } },
    { ...request, filter: { q: "a\0b" } },
    { ...request, idempotencyKey: "bad" },
  ])
    assert.throws(() => exportRequest(input), /INVALID_EXPORT/);
});

test("F07.06 exact money and decimal text, malicious literal prefix normalization", () => {
  assert.equal(
    exportCell(
      { key: "m", type: "money", currency: "MXN" },
      { amountMinor: Number.MAX_SAFE_INTEGER, currency: "MXN" },
    ),
    "90071992547409.91",
  );
  assert.equal(
    exportCell(
      { key: "m", type: "money", currency: "MXN" },
      { amountMinor: -1, currency: "MXN" },
    ),
    "-0.01",
  );
  assert.equal(
    exportCell({ key: "d", type: "decimal" }, "123456789012.123456"),
    "123456789012.123456",
  );
  assert.throws(() =>
    exportCell(
      { key: "m", type: "money", currency: "MXN" },
      { amountMinor: 1, currency: "USD" },
    ),
  );
  for (const value of [
    "=1+1",
    "+SUM(A1:A2)",
    "-1+2",
    "@SUM(A1)",
    " \t=1+1",
    "\u200b=1+1",
    "＝1+1",
    "\tplain",
    "\nplain",
  ]) {
    assert.equal(literalText(value), "'" + value);
  }
  assert.equal(literalText("0023"), "0023");
  assert.throws(() => literalText("bad\0value"));
});

test("AT-F07.06 CSV escaped and XLSX string-only cells round-trip through the bounded importer", async () => {
  const fields = [
    { key: "code", type: "text" },
    { key: "note", type: "text" },
    { key: "amount", type: "money", currency: "MXN" },
    { key: "date", type: "date" },
  ];
  const rows = [
    {
      code: "0012",
      note: '  =SUM(1,2) "quoted"\nline',
      amount: { amountMinor: -123, currency: "MXN" },
      date: "2026-12-13",
    },
  ];
  const csv = await serializeExport({
    format: "csv",
    locale: "es-MX",
    fields,
    rows,
  });
  assert.match(csv.toString(), /"'  =SUM\(1,2\) ""quoted""\nline"/);
  assert.match(csv.toString(), /"-1.23","2026-12-13"/);
  assert.doesNotThrow(() => inspectImport(csv, "csv"));
  const xlsx = await serializeExport({
    format: "xlsx",
    locale: "en-US",
    fields,
    rows,
  });
  assert.doesNotThrow(() => inspectImport(xlsx, "xlsx"));
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(xlsx);
  const sheet = book.getWorksheet("Records");
  assert.equal(sheet.getCell("A2").value, "0012");
  assert.equal(sheet.getCell("B2").value, "'" + rows[0].note);
  assert.equal(sheet.getCell("C2").value, "-1.23");
  assert.equal(sheet.getCell("B2").type, ExcelJS.ValueType.String);
  await assert.rejects(
    serializeExport({
      format: "csv",
      locale: "es-MX",
      fields,
      rows: Array(101).fill(rows[0]),
    }),
    /EXPORT_LIMIT/,
  );
});
