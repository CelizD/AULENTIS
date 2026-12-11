import test from "node:test";
import assert from "node:assert/strict";
import { diffStudioVersions } from "../packages/domain/studio-versions.mjs";
const draft = () => ({
  sections: [
    {
      fields: [
        {
          field: {
            key: "note",
            label: "Note",
            type: "text",
            required: true,
            maxLength: 20,
          },
        },
      ],
    },
  ],
});
test("Studio compatibility permits optional additions and cosmetic edits", () => {
  const first = draft(),
    next = draft();
  next.sections[0].fields[0].field.label = "New title";
  next.sections[0].fields.push({
    field: { key: "extra", type: "boolean", required: false },
  });
  assert.equal(diffStudioVersions(first, next).compatible, true);
  assert.equal(first.sections[0].fields.length, 1);
});
test("Studio compatibility blocks destructive and semantic changes", () => {
  const first = draft();
  for (const modify of [
    (d) => d.sections[0].fields.pop(),
    (d) => (d.sections[0].fields[0].field.maxLength = 10),
    (d) => (d.sections[0].fields[0].field.type = "integer"),
    (d) => d.sections[0].fields.push({ field: { key: "new", required: true } }),
    (d) =>
      (d.sections[0].fields[0].visibleWhen = {
        sourceKey: "other",
        operator: "equals",
        value: true,
      }),
  ]) {
    const next = draft();
    modify(next);
    assert.equal(diffStudioVersions(first, next).compatible, false);
  }
});
