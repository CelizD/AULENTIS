import test from "node:test";
import assert from "node:assert/strict";
import { inspectImport } from "../apps/api/import-ingest.mjs";
import { prepareStage, stageOptions } from "../apps/api/import-staging.mjs";
import {
  validateStagedRows,
  exactMoney,
} from "../packages/database/security/stage-validation.mjs";
const entity = "11111111-1111-4111-8111-111111111111",
  tenant = "22222222-2222-4222-8222-222222222222";
const snapshot = {
  contractVersion: 1,
  entityId: entity,
  name: "Synthetic",
  sections: [
    {
      key: "general",
      label: "General",
      fields: [
        {
          field: {
            key: "code",
            label: "Code",
            type: "text",
            required: true,
            maxLength: 20,
          },
        },
        { field: { key: "date", label: "Date", type: "date", required: true } },
        {
          field: {
            key: "amount",
            label: "Amount",
            type: "money",
            required: true,
            currency: "MXN",
            min: -1000000,
            max: 1000000,
          },
        },
      ],
    },
  ],
};
const mapping = {
  entity,
  schemaRevision: 2,
  expectedVersion: 0,
  sheet: 1,
  header: 1,
  columns: [
    { column: 1, field: "code", mode: "text" },
    { column: 2, field: "date", mode: "date-dmy" },
    { column: 3, field: "amount", mode: "decimal-comma" },
  ],
};
const context = { tenantId: tenant };
function source(csv) {
  const book = { sheets: [], dateSystem: "1900" };
  inspectImport(Buffer.from(csv), "csv", undefined, book);
  return prepareStage(book, mapping);
}
test("AT-F07.03 staging coordinates, required/money validation, exact conversion, all duplicates rejected", () => {
  const options = stageOptions({
    mappingVersion: 1,
    naturalKeys: ["code"],
    strategy: "reject",
  });
  const rows = source(
    'Code,Date,Amount\nA,03/04/2026,"12,34"\nB,31/02/2026,1\nC,,1\nD,03/04/2026,1\nD,03/04/2026,2\nE,03/04/2026,"1,001"\n,,',
  );
  const result = validateStagedRows(
    snapshot,
    mapping,
    options,
    rows,
    context,
    [],
  );
  assert.deepEqual(
    [result.total, result.valid, result.invalid, result.skipped],
    [6, 1, 5, 1],
  );
  assert.deepEqual(result.rows[0].values, {
    code: "A",
    date: "2026-04-03",
    amount: { amountMinor: 1234, currency: "MXN" },
  });
  assert.ok(
    result.errors.some(
      (e) =>
        e.sheet === 1 &&
        e.row === 3 &&
        e.column === 2 &&
        e.code === "FORMAT_MISMATCH",
    ),
  );
  assert.ok(
    result.errors.some(
      (e) => e.row === 4 && e.column === 2 && e.code === "REQUIRED",
    ),
  );
  assert.equal(
    result.errors.filter((e) => e.code === "DUPLICATE_SOURCE").length,
    2,
  );
  assert.ok(
    result.errors.some(
      (e) => e.row === 7 && e.column === 3 && e.code === "INVALID_MONEY",
    ),
  );
  assert.throws(() =>
    stageOptions({ ...options, naturalKeys: ["code", "code"] }),
  );
  assert.throws(() => exactMoney("90071992547410.00", "MXN"));
  assert.deepEqual(exactMoney("-0.01", "MXN"), {
    amountMinor: -1,
    currency: "MXN",
  });
});
test("Explicit reject/update plans, ambiguous target and stale target revision", () => {
  const rows = source("Code,Date,Amount\nA,03/04/2026,1");
  const target = {
    record_id: entity,
    revision: 4,
    schema_revision: 2,
    key_values: { code: "A" },
  };
  const options = {
    mappingVersion: 1,
    naturalKeys: ["code"],
    strategy: "reject",
  };
  const run = (strategy, existing) =>
    validateStagedRows(
      snapshot,
      mapping,
      { ...options, strategy },
      rows,
      context,
      existing,
    );
  assert.equal(run("reject", [target]).errors[0].code, "DUPLICATE_TARGET");
  assert.deepEqual(run("update", [target]).rows[0].target, {
    id: entity,
    revision: 4,
  });
  assert.equal(
    run("update", [target, target]).errors[0].code,
    "AMBIGUOUS_TARGET",
  );
  assert.equal(
    run("update", [{ ...target, schema_revision: 1 }]).errors[0].code,
    "STALE_TARGET_SCHEMA",
  );
  assert.throws(() =>
    validateStagedRows(
      snapshot,
      mapping,
      { ...options, naturalKeys: ["amount"] },
      rows,
      context,
      [],
    ),
  );
});
