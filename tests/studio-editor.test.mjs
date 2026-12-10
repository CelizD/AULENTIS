import test from "node:test";
import assert from "node:assert/strict";
import {
  validateStudioDraft,
  previewStudioDraft,
} from "@aulentis/domain/studio-editor";
const entityId = "00000000-0000-4000-8000-000000000002",
  ctx = { tenantId: "00000000-0000-4000-8000-000000000001" };
const d = () => ({
  contractVersion: 1,
  entityId,
  name: "Synthetic",
  sections: [
    {
      key: "general",
      label: "General",
      fields: [
        {
          field: {
            key: "enabled",
            label: "Enabled",
            type: "boolean",
            required: true,
          },
        },
      ],
    },
    {
      key: "detail",
      label: "Detail",
      fields: [
        {
          field: {
            key: "note",
            label: "Note",
            type: "text",
            required: true,
            maxLength: 12,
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
});
test("AT-F06.02 draft round trip preserves sections, ordered fields and conditions", () => {
  const draft = d(),
    canonical = validateStudioDraft(draft, ctx);
  assert.deepEqual(
    validateStudioDraft(JSON.parse(JSON.stringify(canonical)), ctx),
    canonical,
  );
  assert.deepEqual(
    canonical.sections.map((x) => x.key),
    ["general", "detail"],
  );
  assert.equal(canonical.sections[1].fields[0].field.maxLength, 12);
});
test("AT-F06.02 preview hides required fields and stale sample input without creating records", () => {
  const draft = d();
  const hidden = previewStudioDraft(
    draft,
    { enabled: false, note: "stale" },
    ctx,
  );
  assert.deepEqual(hidden, {
    visibleKeys: ["enabled"],
    values: { enabled: false },
    errors: {},
  });
  const visible = previewStudioDraft(draft, { enabled: true }, ctx);
  assert.deepEqual(visible.visibleKeys, ["enabled", "note"]);
  assert.equal(visible.errors.note, "REQUIRED");
  assert.equal(
    previewStudioDraft(draft, { enabled: true, note: "ok" }, ctx).values.note,
    "ok",
  );
  assert.equal(
    previewStudioDraft(draft, { enabled: "false", note: "stale" }, ctx).errors
      .enabled,
    "INVALID_BOOLEAN",
  );
  assert.equal(
    previewStudioDraft(draft, { enabled: true, note: "x".repeat(13) }, ctx)
      .errors.note,
    "INVALID_STRING",
  );
  assert.deepEqual(draft, d());
});
test("AT-F06.02 rejects forward, circular, unlisted, invalid literal and unknown properties", () => {
  const bad = d();
  bad.sections.reverse();
  assert.throws(() => validateStudioDraft(bad, ctx), /INVALID_CONDITION/);
  const self = d();
  self.sections[0].fields[0].visibleWhen = {
    sourceKey: "enabled",
    operator: "equals",
    value: true,
  };
  assert.throws(() => validateStudioDraft(self, ctx), /INVALID_CONDITION/);
  const op = d();
  op.sections[1].fields[0].visibleWhen.operator = "eval";
  assert.throws(() => validateStudioDraft(op, ctx), /INVALID_CONDITION/);
  const lit = d();
  lit.sections[1].fields[0].visibleWhen.value = "true";
  assert.throws(() => validateStudioDraft(lit, ctx), /INVALID_BOOLEAN/);
  assert.throws(
    () => validateStudioDraft({ ...d(), tenantId: "forged" }, ctx),
    /INVALID_DRAFT/,
  );
  assert.throws(
    () => previewStudioDraft(d(), { enabled: true, unknown: "x" }, ctx),
    /INVALID_DRAFT/,
  );
});
test("AT-F06.02 notEquals and hidden controller chain", () => {
  const draft = d();
  draft.sections[1].fields[0].visibleWhen.operator = "notEquals";
  draft.sections[1].fields.push({
    field: {
      key: "extra",
      label: "Extra",
      type: "text",
      required: false,
      maxLength: 10,
    },
    visibleWhen: { sourceKey: "note", operator: "equals", value: "ok" },
  });
  assert.deepEqual(
    previewStudioDraft(draft, { enabled: true, note: "ok", extra: "x" }, ctx)
      .visibleKeys,
    ["enabled"],
  );
  assert.deepEqual(
    previewStudioDraft(draft, { enabled: false, note: "ok", extra: "x" }, ctx)
      .visibleKeys,
    ["enabled", "note", "extra"],
  );
});
