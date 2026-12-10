import test from "node:test";
import assert from "node:assert/strict";
import {
  STUDIO_TYPES,
  STUDIO_LIMITS,
  StudioValidationError,
  validateStudioSchema,
  validateStudioRecord,
} from "@aulentis/domain/studio";
const tenant = "00000000-0000-4000-8000-000000000001",
  other = "00000000-0000-4000-8000-000000000002";
const entity = "00000000-0000-4000-8000-000000000003",
  target = "00000000-0000-4000-8000-000000000004";
const record = "00000000-0000-4000-8000-000000000005",
  file = "00000000-0000-4000-8000-000000000006";
const ctx = {
  tenantId: tenant,
  resolveEntity: (id) => ({ tenantId: tenant, entityId: id }),
  resolveRecord: (entityId, id) => ({ tenantId: tenant, entityId, id }),
  resolveAttachment: (id) => ({
    tenantId: tenant,
    id,
    ready: true,
    mimeType: "application/pdf",
    sizeBytes: 4,
  }),
};
const field = (key, type, options = {}) => ({
  key,
  label: key,
  type,
  required: true,
  ...options,
});
const schema = (...fields) => ({
  contractVersion: 1,
  entityId: entity,
  fields,
});
const all = schema(
  field("title", "text", { maxLength: 20 }),
  field("count", "integer", { min: 0, max: 100 }),
  field("ratio", "decimal", { precision: 8, scale: 3 }),
  field("cost", "money", { currency: "MXN", min: 0 }),
  field("day", "date"),
  field("active", "boolean"),
  field("kind", "enum", {
    choices: [
      { key: "a", label: "First" },
      { key: "b", label: "Second" },
    ],
  }),
  field("department", "relation", { targetEntityId: target }),
  field("document", "attachment", {
    maxBytes: 5,
    mimeTypes: ["application/pdf"],
  }),
);
const values = {
  title: "Demo",
  count: 2,
  ratio: "12.5",
  cost: { amountMinor: 12575, currency: "MXN" },
  day: "2024-02-29",
  active: false,
  kind: "a",
  department: record,
  document: file,
};
function rejects(fn, code) {
  assert.throws(
    fn,
    (e) => e instanceof StudioValidationError && e.code === code,
  );
}
test("AT-F06.01 all nine types normalize without coercion or float money", () => {
  assert.deepEqual(
    validateStudioSchema(all, ctx).fields.map((x) => x.type),
    STUDIO_TYPES,
  );
  const normalized = validateStudioRecord(all, values, ctx);
  assert.deepEqual(normalized, { ...values, ratio: "12.500" });
  assert.equal(values.ratio, "12.5");
  assert.equal(
    validateStudioRecord(
      schema(field("note", "text", { required: false })),
      {},
      ctx,
    ).note,
    null,
  );
  assert.equal(
    validateStudioRecord(
      schema(field("price", "money", { currency: "USD" })),
      { price: { amountMinor: 1, currency: "USD" } },
      ctx,
    ).price.currency,
    "USD",
  );
});
test("AT-F06.01 duplicate, reserved and malformed keys rejected", () => {
  rejects(
    () =>
      validateStudioSchema(schema(field("a", "date"), field("a", "text")), ctx),
    "DUPLICATE_KEY",
  );
  for (const key of [
    "id",
    "tenant_id",
    "schema_version",
    "revision",
    "status",
    "constructor",
    "prototype",
    "__proto__",
    "Bad",
    "a".repeat(65),
  ])
    rejects(
      () => validateStudioSchema(schema(field(key, "text")), ctx),
      "INVALID_KEY",
    );
  rejects(
    () => validateStudioSchema(schema(field("a", "unknown")), ctx),
    "INVALID_TYPE",
  );
  rejects(
    () =>
      validateStudioSchema(
        { ...schema(field("a", "text")), tenantId: other },
        ctx,
      ),
    "UNKNOWN_PROPERTY",
  );
  rejects(
    () =>
      validateStudioSchema(
        schema({ ...field("a", "text"), script: "eval" }),
        ctx,
      ),
    "UNKNOWN_PROPERTY",
  );
});
test("AT-F06.01 limits, unknown structure and values rejected", () => {
  rejects(
    () =>
      validateStudioSchema(
        schema(
          ...Array.from({ length: STUDIO_LIMITS.fields + 1 }, (_, i) =>
            field("a" + i, "text"),
          ),
        ),
        ctx,
      ),
    "INVALID_LIST",
  );
  rejects(
    () =>
      validateStudioSchema(
        schema(field("a", "text", { maxLength: 2001 })),
        ctx,
      ),
    "OUT_OF_RANGE",
  );
  rejects(
    () =>
      validateStudioSchema(
        schema(field("a", "integer", { min: 3, max: 2 })),
        ctx,
      ),
    "INVALID_BOUNDS",
  );
  rejects(
    () =>
      validateStudioSchema(
        schema(field("a", "decimal", { precision: 2, scale: 3 })),
        ctx,
      ),
    "OUT_OF_RANGE",
  );
  rejects(
    () =>
      validateStudioSchema(
        schema(
          field("a", "enum", {
            choices: [
              { key: "x", label: "X" },
              { key: "x", label: "Y" },
            ],
          }),
        ),
        ctx,
      ),
    "DUPLICATE_KEY",
  );
  rejects(
    () =>
      validateStudioSchema(
        schema(
          field("a", "attachment", { maxBytes: 1, mimeTypes: ["text/html"] }),
        ),
        ctx,
      ),
    "INVALID_MIME",
  );
  rejects(
    () => validateStudioRecord(all, { ...values, tenant_id: other }, ctx),
    "UNKNOWN_PROPERTY",
  );
  rejects(
    () => validateStudioRecord(all, { ...values, title: "x".repeat(21) }, ctx),
    "INVALID_STRING",
  );
  rejects(
    () => validateStudioRecord(all, { ...values, count: 101 }, ctx),
    "OUT_OF_RANGE",
  );
  rejects(
    () => validateStudioRecord(all, { ...values, count: "2" }, ctx),
    "OUT_OF_RANGE",
  );
  rejects(
    () => validateStudioRecord(all, { ...values, count: 1.2 }, ctx),
    "OUT_OF_RANGE",
  );
  rejects(
    () => validateStudioRecord(all, { ...values, ratio: "1e3" }, ctx),
    "INVALID_DECIMAL",
  );
  rejects(
    () => validateStudioRecord(all, { ...values, ratio: "100000.1" }, ctx),
    "OUT_OF_RANGE",
  );
  rejects(
    () => validateStudioRecord(all, { ...values, ratio: "1.0001" }, ctx),
    "OUT_OF_RANGE",
  );
  rejects(
    () =>
      validateStudioRecord(
        all,
        { ...values, cost: { amountMinor: 1.5, currency: "MXN" } },
        ctx,
      ),
    "OUT_OF_RANGE",
  );
  rejects(
    () =>
      validateStudioRecord(
        all,
        { ...values, cost: { amountMinor: 1, currency: "USD" } },
        ctx,
      ),
    "INVALID_CURRENCY",
  );
  rejects(
    () => validateStudioRecord(all, { ...values, day: "2025-02-29" }, ctx),
    "INVALID_DATE",
  );
  rejects(
    () => validateStudioRecord(all, { ...values, active: "false" }, ctx),
    "INVALID_BOOLEAN",
  );
  rejects(
    () => validateStudioRecord(all, { ...values, kind: "c" }, ctx),
    "INVALID_CHOICE",
  );
  rejects(
    () => validateStudioRecord(all, { ...values, title: null }, ctx),
    "REQUIRED",
  );
  rejects(
    () =>
      validateStudioRecord(
        all,
        JSON.parse('{"__proto__":{"polluted":true}}'),
        ctx,
      ),
    "UNKNOWN_PROPERTY",
  );
  rejects(
    () => validateStudioRecord(all, Object.create({ title: "forged" }), ctx),
    "INVALID_OBJECT",
  );
  assert.equal({}.polluted, undefined);
});
test("AT-F06.01 relation and attachment fail closed for invisible or foreign references", () => {
  rejects(
    () => validateStudioSchema(all, { tenantId: tenant }),
    "REFERENCE_NOT_VISIBLE",
  );
  rejects(
    () =>
      validateStudioSchema(all, {
        ...ctx,
        resolveEntity: (id) => ({ tenantId: other, entityId: id }),
      }),
    "REFERENCE_NOT_VISIBLE",
  );
  rejects(
    () =>
      validateStudioSchema(all, {
        ...ctx,
        resolveEntity: () => ({ tenantId: tenant, entityId: entity }),
      }),
    "REFERENCE_NOT_VISIBLE",
  );
  for (const resolveRecord of [
    () => null,
    (entityId, id) => ({ tenantId: other, entityId, id }),
    (_, id) => ({ tenantId: tenant, entityId: entity, id }),
  ])
    rejects(
      () => validateStudioRecord(all, values, { ...ctx, resolveRecord }),
      "REFERENCE_NOT_VISIBLE",
    );
  for (const resolveAttachment of [
    () => null,
    (id) => ({
      tenantId: other,
      id,
      ready: true,
      mimeType: "application/pdf",
      sizeBytes: 4,
    }),
    (id) => ({
      tenantId: tenant,
      id,
      ready: false,
      mimeType: "application/pdf",
      sizeBytes: 4,
    }),
    (id) => ({
      tenantId: tenant,
      id,
      ready: true,
      mimeType: "application/pdf",
      sizeBytes: 6,
    }),
    (id) => ({
      tenantId: tenant,
      id,
      ready: true,
      mimeType: "text/plain",
      sizeBytes: 4,
    }),
  ])
    rejects(
      () => validateStudioRecord(all, values, { ...ctx, resolveAttachment }),
      "REFERENCE_NOT_VISIBLE",
    );
});
test("AT-F06.01 schema output can be revalidated and input is not modified", () => {
  const source = schema(
    field("title", "text"),
    field("ratio", "decimal", { precision: 2, scale: 2 }),
  );
  const canonical = validateStudioSchema(source, ctx);
  assert.equal(source.fields[0].maxLength, undefined);
  assert.equal(canonical.fields[0].maxLength, 2000);
  assert.deepEqual(validateStudioSchema(canonical, ctx), canonical);
  assert.equal(
    validateStudioRecord(canonical, { title: "x", ratio: "-0.0" }, ctx).ratio,
    "0.00",
  );
});
