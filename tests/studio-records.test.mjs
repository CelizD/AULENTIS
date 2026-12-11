import test from "node:test";
import assert from "node:assert/strict";
import {
  validateStudioEntry,
  viewGroups,
} from "../packages/domain/studio-records.mjs";
const entityId = "00000000-0000-4000-8000-000000000002",
  context = { tenantId: "00000000-0000-4000-8000-000000000001" };
const snapshot = {
  contractVersion: 1,
  entityId,
  name: "Synthetic",
  sections: [
    {
      key: "section",
      label: "Section",
      fields: [
        {
          field: {
            key: "enabled",
            label: "Enabled",
            type: "boolean",
            required: true,
          },
        },
        {
          field: {
            key: "note",
            label: "Note",
            type: "text",
            required: true,
            maxLength: 10,
          },
          visibleWhen: {
            sourceKey: "enabled",
            operator: "equals",
            value: true,
          },
        },
      ],
    },
  ],
};
test("shared record validation rejects hidden values and validates required visible values", () => {
  assert.deepEqual(validateStudioEntry(snapshot, { enabled: false }, context), {
    enabled: false,
  });
  assert.throws(
    () =>
      validateStudioEntry(
        snapshot,
        { enabled: false, note: "hidden" },
        context,
      ),
    /HIDDEN_FIELD/,
  );
  assert.throws(
    () => validateStudioEntry(snapshot, { enabled: true }, context),
    /INVALID_RECORD/,
  );
  assert.deepEqual(
    validateStudioEntry(snapshot, { enabled: true, note: "ok" }, context),
    { enabled: true, note: "ok" },
  );
});
test("Kanban includes empty stages and calendar groups by civil date", () => {
  const rows = [
    { values_json: { stage: "open", due: "2026-12-10" } },
    { values_json: { stage: "open", due: "2026-12-10" } },
  ];
  const groups = viewGroups(
    rows,
    {
      key: "stage",
      choices: [
        { key: "open", label: "Open" },
        { key: "done", label: "Done" },
      ],
    },
    "kanban",
  );
  assert.equal(groups.find((g) => g.key === "open").items.length, 2);
  assert.equal(groups.find((g) => g.key === "done").items.length, 0);
  assert.equal(
    viewGroups(rows, { key: "due" }, "calendar")[0].key,
    "2026-12-10",
  );
});
