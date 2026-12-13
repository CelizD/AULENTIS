import test from "node:test";
import assert from "node:assert/strict";
import {
  moneyTotals,
  moneyAdjustment,
} from "../packages/database/security/import-money.mjs";
import {
  checkLinks,
  checkReversal,
} from "../packages/database/security/import-reconciliation.mjs";

const snapshot = {
  sections: [
    {
      fields: [
        { field: { key: "mxn", type: "money", currency: "MXN" } },
        { field: { key: "usd", type: "money", currency: "USD" } },
      ],
    },
  ],
};
test("AT-F07.05 sums exact minor units beyond safe total, separated by field and currency", () => {
  const money = (amountMinor, currency = "MXN") => ({ amountMinor, currency });
  const totals = moneyTotals(snapshot, [
    { mxn: money(Number.MAX_SAFE_INTEGER), usd: money(100, "USD") },
    { mxn: money(Number.MAX_SAFE_INTEGER), usd: money(-21, "USD") },
    { mxn: money(-1) },
  ]);
  assert.deepEqual(totals, [
    {
      field: "mxn",
      currency: "MXN",
      count: 3,
      amountMinor: "18014398509481981",
    },
    { field: "usd", currency: "USD", count: 2, amountMinor: "79" },
  ]);
  assert.deepEqual(
    moneyAdjustment(totals, moneyTotals(snapshot, [{ mxn: money(1) }])),
    [
      { field: "mxn", currency: "MXN", amountMinor: "18014398509481980" },
      { field: "usd", currency: "USD", amountMinor: "79" },
    ],
  );
  assert.throws(
    () => moneyTotals(snapshot, [{ mxn: money(1, "USD") }]),
    /INVALID_RECONCILIATION_MONEY/,
  );
  assert.throws(
    () => moneyTotals(snapshot, [{ mxn: money(1.2) }]),
    /INVALID_RECONCILIATION_MONEY/,
  );
});

test("AT-F07.05 rejects incomplete links and rollback after any linked record changes", () => {
  const outcome = { state: "committed", row_count: 1, schema_revision: 2 };
  const row = {
    revision: 3,
    previous_revision: 2,
    imported_schema: 2,
    imported_deleted: false,
    previous_schema: 2,
    previous_deleted: false,
    previous_values: { code: "existing" },
    current_revision: 3,
    current_deleted: false,
  };
  assert.doesNotThrow(() => checkReversal(outcome, [row], 2));
  assert.throws(() => checkLinks(outcome, []), /IMPORT_LINKS_INCONSISTENT/);
  assert.throws(
    () => checkLinks(outcome, [{ ...row, previous_values: null }]),
    /IMPORT_LINKS_INCONSISTENT/,
  );
  assert.throws(
    () => checkReversal(outcome, [{ ...row, current_revision: 4 }], 2),
    /ROLLBACK_TARGET_CHANGED/,
  );
  assert.throws(
    () => checkReversal(outcome, [{ ...row, current_deleted: true }], 2),
    /ROLLBACK_TARGET_CHANGED/,
  );
  assert.throws(
    () => checkReversal(outcome, [row], 4),
    /ROLLBACK_SCHEMA_CHANGED/,
  );
  assert.throws(
    () =>
      checkReversal(
        outcome,
        [{ ...row, revision: 10000, current_revision: 10000 }],
        2,
      ),
    /ROLLBACK_TARGET_CHANGED/,
  );
});
