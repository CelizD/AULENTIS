import {
  validateStudioSchema,
  validateStudioRecord,
  StudioValidationError,
  STUDIO_LIMITS,
} from "./studio.mjs";
const fail = (code, path) => {
  throw new StudioValidationError(code, path);
};
const key = /^[a-z][a-z0-9_]{0,63}$/;
function exact(value, allowed, path) {
  if (
    !value ||
    typeof value !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
    Reflect.ownKeys(value).some(
      (k) =>
        typeof k !== "string" ||
        !allowed.includes(k) ||
        !Object.hasOwn(Object.getOwnPropertyDescriptor(value, k), "value"),
    )
  )
    fail("INVALID_DRAFT", path);
}
function list(value, max, path) {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > max ||
    Reflect.ownKeys(value).length !== value.length + 1
  )
    fail("INVALID_DRAFT", path);
  for (let i = 0; i < value.length; i++)
    if (
      !Object.hasOwn(value, i) ||
      !Object.hasOwn(Object.getOwnPropertyDescriptor(value, String(i)), "value")
    )
      fail("INVALID_DRAFT", path);
}
function label(value, path) {
  if (typeof value !== "string" || !value.trim() || value.length > 160)
    fail("INVALID_DRAFT", path);
  return value;
}
export const STUDIO_DRAFT_LIMITS = Object.freeze({
  sections: 10,
  bytes: 100_000,
});
/** Strict draft; conditions may reference only earlier scalar controls. */
export function validateStudioDraft(input, context) {
  exact(input, ["contractVersion", "entityId", "name", "sections"], "draft");
  list(input.sections, STUDIO_DRAFT_LIMITS.sections, "draft.sections");
  const sectionKeys = new Set(),
    rows = [];
  for (const [i, section] of input.sections.entries()) {
    const sp = "draft.sections[" + i + "]";
    exact(section, ["key", "label", "fields"], sp);
    if (
      typeof section.key !== "string" ||
      !key.test(section.key) ||
      sectionKeys.has(section.key)
    )
      fail("INVALID_SECTION", sp + ".key");
    sectionKeys.add(section.key);
    label(section.label, sp + ".label");
    list(section.fields, STUDIO_LIMITS.fields, sp + ".fields");
    for (const row of section.fields) {
      exact(row, ["field", "visibleWhen"], sp + ".fields");
      rows.push(row);
      if (rows.length > STUDIO_LIMITS.fields)
        fail("INVALID_DRAFT", "draft.fields");
    }
  }
  const schema = validateStudioSchema(
    {
      contractVersion: input.contractVersion,
      entityId: input.entityId,
      fields: rows.map((r) => r.field),
    },
    context,
  );
  const earlier = new Map();
  let offset = 0;
  const sections = input.sections.map((section) => ({
    key: section.key,
    label: section.label,
    fields: section.fields.map((row) => {
      const field = schema.fields[offset++],
        condition = row.visibleWhen;
      let visibleWhen;
      if (condition !== undefined) {
        exact(
          condition,
          ["sourceKey", "operator", "value"],
          "draft.visibility",
        );
        const source = earlier.get(condition.sourceKey);
        if (
          !source ||
          !["boolean", "enum", "text", "integer"].includes(source.type) ||
          !["equals", "notEquals"].includes(condition.operator) ||
          condition.value === null ||
          condition.value === undefined
        )
          fail("INVALID_CONDITION", "draft.visibility");
        const normalized = validateStudioRecord(
          {
            contractVersion: 1,
            entityId: schema.entityId,
            fields: [{ ...source, required: true }],
          },
          { [source.key]: condition.value },
          context,
        );
        visibleWhen = {
          sourceKey: source.key,
          operator: condition.operator,
          value: normalized[source.key],
        };
      }
      earlier.set(field.key, field);
      return visibleWhen ? { field, visibleWhen } : { field };
    }),
  }));
  const draft = {
    contractVersion: 1,
    entityId: schema.entityId,
    name: label(input.name, "draft.name"),
    sections,
  };
  if (
    new TextEncoder().encode(JSON.stringify(draft)).length >
    STUDIO_DRAFT_LIMITS.bytes
  )
    fail("INVALID_DRAFT", "draft.size");
  return draft;
}
/** Preview only: no callbacks for writes, hidden inputs ignored, errors keyed by field. */
export function previewStudioDraft(input, raw, context) {
  const draft = validateStudioDraft(input, context);
  exact(
    raw,
    draft.sections.flatMap((s) => s.fields.map((r) => r.field.key)),
    "preview.values",
  );
  const visibleKeys = [],
    values = {},
    errors = {};
  for (const section of draft.sections)
    for (const { field, visibleWhen } of section.fields) {
      if (visibleWhen) {
        const k = visibleWhen.sourceKey;
        if (
          !Object.hasOwn(values, k) ||
          values[k] === null ||
          Object.hasOwn(errors, k)
        )
          continue;
        const equals = values[k] === visibleWhen.value;
        if (visibleWhen.operator === "equals" ? !equals : equals) continue;
      }
      visibleKeys.push(field.key);
      try {
        values[field.key] = validateStudioRecord(
          { contractVersion: 1, entityId: draft.entityId, fields: [field] },
          Object.hasOwn(raw, field.key) ? { [field.key]: raw[field.key] } : {},
          context,
        )[field.key];
      } catch (error) {
        if (!(error instanceof StudioValidationError)) throw error;
        errors[field.key] = error.code;
      }
    }
  return { visibleKeys, values, errors };
}
