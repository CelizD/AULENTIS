import test from "node:test";
import assert from "node:assert/strict";
import {
  stageFingerprint,
  validateCommitPlan,
  confirmationInput,
} from "../packages/database/security/import-confirm.mjs";
const id = "11111111-1111-4111-8111-111111111111";
const stage = {
  id,
  receipt_id: id,
  sha256: "a".repeat(64),
  mapping_version: 1,
  entity_id: id,
  schema_revision: 2,
  sheet: 1,
  natural_keys: ["code"],
  duplicate_strategy: "update",
  total: 2,
  valid: 2,
  invalid: 0,
  skipped: 0,
  rows_text: "[]",
  rows_json: [
    { row: 2, values: { code: "new" }, action: "insert", target: null },
    {
      row: 3,
      values: { code: "old" },
      action: "update",
      target: { id, revision: 1 },
    },
  ],
};
const existing = [
  {
    record_id: id,
    revision: 1,
    schema_revision: 2,
    key_values: { code: "old" },
  },
];
test("AT-F07.04 preflight detects drift, duplicate keys, invalid/oversized batches and stale target revisions", () => {
  assert.doesNotThrow(() => validateCommitPlan(stage, existing));
  assert.throws(
    () => validateCommitPlan(stage, [{ ...existing[0], revision: 2 }]),
    /TARGET_CHANGED/,
  );
  assert.throws(
    () =>
      validateCommitPlan(stage, [
        ...existing,
        { ...existing[0], key_values: { code: "new" } },
      ]),
    /TARGET_CHANGED/,
  );
  assert.throws(
    () => validateCommitPlan({ ...stage, invalid: 1 }, existing),
    /STAGE_NOT_COMMITTABLE/,
  );
  assert.throws(
    () => validateCommitPlan({ ...stage, valid: 101, total: 101 }, existing),
    /STAGE_NOT_COMMITTABLE/,
  );
  assert.throws(
    () =>
      validateCommitPlan(
        {
          ...stage,
          rows_json: [stage.rows_json[0], { ...stage.rows_json[0], row: 3 }],
        },
        existing,
      ),
    /INVALID_STAGE_PLAN/,
  );
});
test("stage fingerprint binds source and mapping; strict idempotency contract", () => {
  const stageHash = stageFingerprint(stage);
  assert.notEqual(stageHash, stageFingerprint({ ...stage, rows_text: "[1]" }));
  assert.notEqual(
    stageHash,
    stageFingerprint({ ...stage, mapping_version: 2 }),
  );
  assert.notEqual(
    stageHash,
    stageFingerprint({ ...stage, sha256: "b".repeat(64) }),
  );
  assert.deepEqual(confirmationInput({ stageHash, idempotencyKey: id }), {
    stageHash,
    idempotencyKey: id,
  });
  assert.throws(() =>
    confirmationInput({ stageHash, idempotencyKey: id, partial: true }),
  );
});
