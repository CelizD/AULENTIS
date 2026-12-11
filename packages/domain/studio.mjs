// F06.01: pure server-side validation. Trusted context is never sourced from request JSON.
export const STUDIO_LIMITS = Object.freeze({
  fields: 40,
  key: 64,
  label: 160,
  text: 2000,
  choices: 100,
  decimalPrecision: 15,
  decimalScale: 6,
  attachmentBytes: 10_000_000,
});
export const STUDIO_TYPES = Object.freeze([
  "text",
  "integer",
  "decimal",
  "money",
  "date",
  "boolean",
  "enum",
  "relation",
  "attachment",
]);
const RESERVED = new Set([
  "id",
  "tenant_id",
  "tenantid",
  "institution_id",
  "institutionid",
  "campus_id",
  "campusid",
  "app_id",
  "appid",
  "entity_id",
  "entityid",
  "schema_version",
  "schemaversion",
  "schema_version_id",
  "revision",
  "created_at",
  "createdat",
  "updated_at",
  "updatedat",
  "deleted_at",
  "deletedat",
  "created_by",
  "updated_by",
  "deleted_by",
  "status",
  "step",
  "constructor",
  "prototype",
  "__proto__",
]);
const KEY = /^[a-z][a-z0-9_]{0,63}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MIME = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/plain",
]);
const CURRENCIES = new Set(["MXN", "USD"]);
export class StudioValidationError extends Error {
  constructor(code, path) {
    super(code + ": " + path);
    this.name = "StudioValidationError";
    this.code = code;
    this.path = path;
  }
}
function fail(code, path) {
  throw new StudioValidationError(code, path);
}
function object(value, path, allowed) {
  if (
    !value ||
    typeof value !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    fail("INVALID_OBJECT", path);
  const keys = Reflect.ownKeys(value);
  if (
    keys.length > STUDIO_LIMITS.fields ||
    keys.some(
      (k) =>
        typeof k !== "string" ||
        (allowed && !allowed.includes(k)) ||
        !Object.hasOwn(Object.getOwnPropertyDescriptor(value, k), "value"),
    )
  )
    fail("UNKNOWN_PROPERTY", path);
  return value;
}
function own(value, key) {
  return Object.hasOwn(value, key) ? value[key] : undefined;
}
function string(value, path, max) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    fail("INVALID_STRING", path);
  return value;
}
function uuid(value, path) {
  if (typeof value !== "string" || !UUID.test(value)) fail("INVALID_ID", path);
  return value;
}
function int(
  value,
  path,
  min = Number.MIN_SAFE_INTEGER,
  max = Number.MAX_SAFE_INTEGER,
) {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    fail("OUT_OF_RANGE", path);
  return value === 0 ? 0 : value;
}
function boolean(value, path) {
  if (typeof value !== "boolean") fail("INVALID_BOOLEAN", path);
  return value;
}
function list(value, path, max) {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > max ||
    Reflect.ownKeys(value).length !== value.length + 1
  )
    fail("INVALID_LIST", path);
  // Reject sparse or non-data arrays, not just arrays whose enumerable size matches.
  for (let i = 0; i < value.length; i++)
    if (
      !Object.hasOwn(value, i) ||
      !Object.hasOwn(Object.getOwnPropertyDescriptor(value, String(i)), "value")
    )
      fail("INVALID_LIST", path);
  return value;
}
function key(value, path) {
  if (typeof value !== "string" || !KEY.test(value) || RESERVED.has(value))
    fail("INVALID_KEY", path);
  return value;
}
function bounds(field, path) {
  const min = own(field, "min"),
    max = own(field, "max");
  if (min !== undefined) int(min, path + ".min");
  if (max !== undefined) int(max, path + ".max");
  if (min !== undefined && max !== undefined && min > max)
    fail("INVALID_BOUNDS", path);
  return {
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
  };
}
function trusted(context) {
  if (!context || typeof context !== "object")
    fail("INVALID_CONTEXT", "context");
  uuid(context.tenantId, "context.tenantId");
  return context;
}
function sameTenant(result, context, path) {
  if (
    !result ||
    typeof result !== "object" ||
    result.tenantId !== context.tenantId
  )
    fail("REFERENCE_NOT_VISIBLE", path);
  return result;
}
const base = ["key", "label", "type", "required"];
const config = Object.freeze({
  text: ["maxLength"],
  integer: ["min", "max"],
  decimal: ["precision", "scale"],
  money: ["currency", "min", "max"],
  date: [],
  boolean: [],
  enum: ["choices"],
  relation: ["targetEntityId"],
  attachment: ["maxBytes", "mimeTypes"],
});
/** Validate schema definition using trusted, permission-filtered entity lookup. No persistence. */
export function validateStudioSchema(input, context) {
  const ctx = trusted(context);
  object(input, "schema", ["contractVersion", "entityId", "fields"]);
  if (own(input, "contractVersion") !== 1)
    fail("INVALID_VERSION", "schema.contractVersion");
  const entityId = uuid(own(input, "entityId"), "schema.entityId");
  const keys = new Set();
  const fields = list(
    own(input, "fields"),
    "schema.fields",
    STUDIO_LIMITS.fields,
  ).map((field, i) => {
    const path = "schema.fields[" + i + "]";
    object(field, path);
    const type = own(field, "type");
    if (typeof type !== "string" || !Object.hasOwn(config, type))
      fail("INVALID_TYPE", path + ".type");
    object(field, path, [...base, ...config[type]]);
    const k = key(own(field, "key"), path + ".key");
    if (keys.has(k)) fail("DUPLICATE_KEY", path + ".key");
    keys.add(k);
    const common = {
      key: k,
      label: string(own(field, "label"), path + ".label", STUDIO_LIMITS.label),
      type,
      required: boolean(own(field, "required"), path + ".required"),
    };
    switch (type) {
      case "text":
        return {
          ...common,
          maxLength: int(
            own(field, "maxLength") === undefined
              ? STUDIO_LIMITS.text
              : own(field, "maxLength"),
            path + ".maxLength",
            1,
            STUDIO_LIMITS.text,
          ),
        };
      case "integer":
        return { ...common, ...bounds(field, path) };
      case "decimal": {
        const precision = int(
          own(field, "precision"),
          path + ".precision",
          1,
          STUDIO_LIMITS.decimalPrecision,
        );
        const scale = int(
          own(field, "scale"),
          path + ".scale",
          0,
          Math.min(precision, STUDIO_LIMITS.decimalScale),
        );
        return { ...common, precision, scale };
      }
      case "money": {
        const currency = own(field, "currency");
        if (!CURRENCIES.has(currency))
          fail("INVALID_CURRENCY", path + ".currency");
        return { ...common, currency, ...bounds(field, path) };
      }
      case "enum": {
        const ids = new Set();
        const choices = list(
          own(field, "choices"),
          path + ".choices",
          STUDIO_LIMITS.choices,
        ).map((choice, j) => {
          const cp = path + ".choices[" + j + "]";
          object(choice, cp, ["key", "label"]);
          const id = key(own(choice, "key"), cp + ".key");
          if (ids.has(id)) fail("DUPLICATE_KEY", cp + ".key");
          ids.add(id);
          return {
            key: id,
            label: string(
              own(choice, "label"),
              cp + ".label",
              STUDIO_LIMITS.label,
            ),
          };
        });
        return { ...common, choices };
      }
      case "relation": {
        const targetEntityId = uuid(
          own(field, "targetEntityId"),
          path + ".targetEntityId",
        );
        const target = sameTenant(
          ctx.resolveEntity?.(targetEntityId),
          ctx,
          path + ".targetEntityId",
        );
        if (target.entityId !== targetEntityId)
          fail("REFERENCE_NOT_VISIBLE", path + ".targetEntityId");
        return { ...common, targetEntityId };
      }
      case "attachment": {
        const maxBytes = int(
          own(field, "maxBytes"),
          path + ".maxBytes",
          1,
          STUDIO_LIMITS.attachmentBytes,
        );
        const mimeTypes = list(
          own(field, "mimeTypes"),
          path + ".mimeTypes",
          MIME.size,
        ).map((mime) => {
          if (!MIME.has(mime)) fail("INVALID_MIME", path + ".mimeTypes");
          return mime;
        });
        if (new Set(mimeTypes).size !== mimeTypes.length)
          fail("DUPLICATE_KEY", path + ".mimeTypes");
        return { ...common, maxBytes, mimeTypes };
      }
      default:
        return common;
    }
  });
  return { contractVersion: 1, entityId, fields };
}
function decimal(value, field, path) {
  if (
    typeof value !== "string" ||
    value.length > STUDIO_LIMITS.decimalPrecision + 2
  )
    fail("INVALID_DECIMAL", path);
  const m = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?$/.exec(value);
  if (!m) fail("INVALID_DECIMAL", path);
  const [, _sign, whole, fraction = ""] = m;
  if (
    fraction.length > field.scale ||
    (whole === "0" ? 0 : whole.length) > field.precision - field.scale
  )
    fail("OUT_OF_RANGE", path);
  const padded = fraction.padEnd(field.scale, "0");
  return (
    (m[1] && (whole !== "0" || /[1-9]/.test(padded)) ? "-" : "") +
    whole +
    (field.scale ? "." + padded : "")
  );
}
function fieldValue(field, value, ctx, path) {
  if (value === undefined || value === null) {
    if (field.required) fail("REQUIRED", path);
    return null;
  }
  switch (field.type) {
    case "text":
      if (
        typeof value !== "string" ||
        value.length > field.maxLength ||
        (field.required && !value.trim())
      )
        fail("INVALID_STRING", path);
      return value;
    case "integer":
      return int(value, path, field.min, field.max);
    case "decimal":
      return decimal(value, field, path);
    case "money": {
      object(value, path, ["amountMinor", "currency"]);
      if (own(value, "currency") !== field.currency)
        fail("INVALID_CURRENCY", path + ".currency");
      return {
        amountMinor: int(
          own(value, "amountMinor"),
          path + ".amountMinor",
          field.min,
          field.max,
        ),
        currency: field.currency,
      };
    }
    case "date": {
      if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        value.startsWith("0000")
      )
        fail("INVALID_DATE", path);
      const d = new Date(value + "T00:00:00Z");
      if (
        !Number.isFinite(d.valueOf()) ||
        d.toISOString().slice(0, 10) !== value
      )
        fail("INVALID_DATE", path);
      return value;
    }
    case "boolean":
      return boolean(value, path);
    case "enum":
      if (!field.choices.some((c) => c.key === value))
        fail("INVALID_CHOICE", path);
      return value;
    case "relation": {
      const id = uuid(value, path);
      const record = sameTenant(
        ctx.resolveRecord?.(field.targetEntityId, id),
        ctx,
        path,
      );
      if (record.id !== id || record.entityId !== field.targetEntityId)
        fail("REFERENCE_NOT_VISIBLE", path);
      return id;
    }
    case "attachment": {
      const id = uuid(value, path);
      const file = sameTenant(ctx.resolveAttachment?.(id), ctx, path);
      if (
        file.id !== id ||
        file.ready !== true ||
        !field.mimeTypes.includes(file.mimeType) ||
        !Number.isSafeInteger(file.sizeBytes) ||
        file.sizeBytes < 1 ||
        file.sizeBytes > field.maxBytes
      )
        fail("REFERENCE_NOT_VISIBLE", path);
      return id;
    }
    default:
      fail("INVALID_TYPE", path);
  }
}
/** Canonical record validation for future API/importer; unknown keys fail, optional fields become null. */
export function validateStudioRecord(schema, input, context) {
  const ctx = trusted(context);
  const validated = validateStudioSchema(schema, ctx);
  object(
    input,
    "values",
    validated.fields.map((f) => f.key),
  );
  return Object.fromEntries(
    validated.fields.map((field) => [
      field.key,
      fieldValue(field, own(input, field.key), ctx, "values." + field.key),
    ]),
  );
}
