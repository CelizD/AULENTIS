// Pure domain contract. Only a verified server-side context/catalog may authorize references.
// This module is not a persistence layer or an HTTP authorization boundary.
export const STUDIO_SCHEMA_FORMAT = 1;
export const STUDIO_LIMITS = Object.freeze({
  fields: 40,
  schemaBytes: 65536,
  recordBytes: 65536,
  depth: 8,
  label: 160,
  text: 2000,
  options: 100,
  decimalDigits: 15,
  decimalScale: 6,
});
export const FIELD_TYPES = Object.freeze([
  "text", "integer", "decimal", "money", "date", "boolean", "enum", "relation", "attachment",
]);
const reserved = new Set([
  "id", "institution_id", "institutionId", "tenant_id", "tenantId", "app_id",
  "appId", "schema_version", "schemaVersion", "revision", "status", "created_at",
  "createdAt", "updated_at", "updatedAt", "__proto__", "prototype", "constructor",
  "deleted_at", "deletedAt", "actor_subject", "actorSubject",
]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const keyPattern = /^[a-z][a-z0-9_]{0,63}$/;
const optionPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const own = (o, k) => Object.hasOwn(o, k);
const plain = (value) => value !== null && typeof value === "object" &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const label = (v) => typeof v === "string" && v.trim().length > 0 &&
  v.length <= STUDIO_LIMITS.label;
const isUuid = (v) => typeof v === "string" && uuid.test(v);
export class StudioError extends Error {
  constructor(code, path = "") {
    super(code);
    this.name = "StudioError";
    this.code = code;
    this.path = path;
  }
}
function fail(code, path) { throw new StudioError(code, path); }
function exact(o, allowed, required, path) {
  if (!plain(o)) fail("INVALID_OBJECT", path);
  for (const k of Object.keys(o)) if (!allowed.includes(k)) fail("UNKNOWN_PROPERTY", path + "." + k);
  for (const k of required) if (!own(o, k)) fail("MISSING_PROPERTY", path + "." + k);
}
// Reject non-JSON values, exotic objects, getters, cycles, prototype keys and unbounded
// nesting before serializing. Inputs are intended to come from bounded parsed JSON.
function bounded(value, maxBytes) {
  let nodes = 0;
  const seen = new Set();
  const inspect = (v, depth) => {
    if (++nodes > 12000 || depth > STUDIO_LIMITS.depth) fail("PAYLOAD_LIMIT", "");
    if (v === null || typeof v === "boolean") return;
    if (typeof v === "string") {
      if (v.length > maxBytes) fail("PAYLOAD_LIMIT", "");
      return;
    }
    if (typeof v === "number") {
      if (!Number.isFinite(v)) fail("INVALID_JSON", "");
      return;
    }
    if ((!Array.isArray(v) && !plain(v)) || seen.has(v)) fail("INVALID_JSON", "");
    seen.add(v);
    if (Array.isArray(v) && v.length > 1000) fail("PAYLOAD_LIMIT", "");
    for (const k of Object.keys(v)) {
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !own(d, "value") || ["__proto__", "prototype", "constructor"].includes(k)) fail("INVALID_JSON", "");
      inspect(d.value, depth + 1);
    }
    if (Array.isArray(v) && Object.keys(v).length !== v.length) fail("INVALID_JSON", "");
    seen.delete(v);
  };
  inspect(value, 0);
  if (new TextEncoder().encode(JSON.stringify(value)).length > maxBytes) fail("PAYLOAD_LIMIT", "");
}
function contextTenant(context) {
  if (!isUuid(context?.institutionId)) fail("REFERENCE_DENIED", "");
  return context.institutionId;
}
function refAllowed(context, id, kind, path) {
  const tenant = contextTenant(context);
  const resolve = kind === "entity" ? context.resolveEntity : kind === "record" ? context.resolveRecord : context.resolveAttachment;
  if (typeof resolve !== "function") fail("REFERENCE_DENIED", path);
  const item = resolve(id);
  if (!item || item.id !== id || item.institutionId !== tenant || item.authorized !== true || item.active !== true) fail("REFERENCE_DENIED", path);
  return item;
}
function safeInt(v, min, max, path) {
  if (!Number.isSafeInteger(v) || v < min || v > max) fail("OUT_OF_RANGE", path);
  return v;
}
const validDate = (v) => {
  if (typeof v !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v) || v.startsWith("0000")) return false;
  const d = new Date(v + "T00:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === v;
};
function decimal(v, scale, path) {
  if (typeof v !== "string" || !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(v)) fail("INVALID_DECIMAL", path);
  const [whole, fraction = ""] = v.replace(/^-/, "").split(".");
  if (fraction.length > scale || whole.length + fraction.length > STUDIO_LIMITS.decimalDigits) fail("OUT_OF_RANGE", path);
  const trimmed = fraction.replace(/0+$/, "");
  const result = whole + (trimmed ? "." + trimmed : "");
  return v.startsWith("-") && result !== "0" ? "-" + result : result;
}
function fieldContract(f, seen, context, i) {
  const path = "fields." + i;
  if (!plain(f) || !FIELD_TYPES.includes(f.type)) fail("INVALID_TYPE", path);
  const base = ["key", "label", "type", "required"];
  const extras = {
    text: ["maxLength"],
    integer: ["min", "max"],
    decimal: ["scale"],
    money: ["currency"],
    date: [], boolean: [],
    enum: ["options"],
    relation: ["targetEntityId"],
    attachment: [],
  }[f.type];
  exact(f, [...base, ...extras], [...base, ...extras], path);
  if (typeof f.key !== "string" || !keyPattern.test(f.key) || reserved.has(f.key) || seen.has(f.key)) fail("INVALID_FIELD_KEY", path + ".key");
  if (!label(f.label) || typeof f.required !== "boolean") fail("INVALID_FIELD", path);
  seen.add(f.key);
  switch (f.type) {
    case "text": safeInt(f.maxLength, 1, STUDIO_LIMITS.text, path + ".maxLength"); break;
    case "integer":
      safeInt(f.min, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, path + ".min");
      safeInt(f.max, f.min, Number.MAX_SAFE_INTEGER, path + ".max");
      break;
    case "decimal": safeInt(f.scale, 0, STUDIO_LIMITS.decimalScale, path + ".scale"); break;
    case "money": if (!["MXN", "USD"].includes(f.currency)) fail("INVALID_CURRENCY", path); break;
    case "enum": {
      if (!Array.isArray(f.options) || f.options.length < 1 || f.options.length > STUDIO_LIMITS.options) fail("INVALID_OPTIONS", path);
      const keys = new Set();
      for (const o of f.options) {
        exact(o, ["key", "label"], ["key", "label"], path + ".options");
        if (typeof o.key !== "string" || !optionPattern.test(o.key) || !label(o.label) || keys.has(o.key)) fail("INVALID_OPTIONS", path);
        keys.add(o.key);
      }
      break;
    }
    case "relation":
      if (!isUuid(f.targetEntityId)) fail("REFERENCE_DENIED", path);
      refAllowed(context, f.targetEntityId, "entity", path);
      break;
  }
}
export function validateStudioSchema(input, context = {}) {
  bounded(input, STUDIO_LIMITS.schemaBytes);
  exact(input, ["format", "entityId", "fields"], ["format", "entityId", "fields"], "schema");
  if (input.format !== STUDIO_SCHEMA_FORMAT || !isUuid(input.entityId)) fail("INVALID_SCHEMA", "schema");
  // Even the schema's own entity must come from a trusted authorized catalog.
  refAllowed(context, input.entityId, "entity", "entityId");
  if (!Array.isArray(input.fields) || input.fields.length < 1 || input.fields.length > STUDIO_LIMITS.fields) fail("INVALID_FIELD_COUNT", "fields");
  const seen = new Set();
  input.fields.forEach((f, i) => fieldContract(f, seen, context, i));
  return JSON.parse(JSON.stringify(input));
}
function fieldValue(f, v, context) {
  const path = f.key;
  if (v === null || v === undefined) {
    if (f.required) fail("REQUIRED", path);
    return null;
  }
  switch (f.type) {
    case "text":
      if (typeof v !== "string" || v.length > f.maxLength || (f.required && !v.trim())) fail("INVALID_TEXT", path);
      return v;
    case "integer": return safeInt(v, f.min, f.max, path);
    case "decimal": return decimal(v, f.scale, path);
    case "money":
      exact(v, ["amountMinor", "currency"], ["amountMinor", "currency"], path);
      if (v.currency !== f.currency) fail("INVALID_CURRENCY", path);
      return { amountMinor: safeInt(v.amountMinor, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, path), currency: v.currency };
    case "date":
      if (!validDate(v)) fail("INVALID_DATE", path);
      return v;
    case "boolean":
      if (typeof v !== "boolean") fail("INVALID_BOOLEAN", path);
      return v;
    case "enum":
      if (typeof v !== "string" || !f.options.some(o => o.key === v)) fail("INVALID_OPTION", path);
      return v;
    case "relation": {
      if (!isUuid(v)) fail("REFERENCE_DENIED", path);
      const record = refAllowed(context, v, "record", path);
      if (record.entityId !== f.targetEntityId) fail("REFERENCE_DENIED", path);
      return v;
    }
    case "attachment":
      if (!isUuid(v)) fail("REFERENCE_DENIED", path);
      refAllowed(context, v, "attachment", path);
      return v;
  }
  fail("INVALID_TYPE", path);
}
export function validateStudioRecord(schema, values, context = {}) {
  const validated = validateStudioSchema(schema, context);
  bounded(values, STUDIO_LIMITS.recordBytes);
  const keys = validated.fields.map(f => f.key);
  exact(values, keys, [], "values");
  return Object.fromEntries(validated.fields.map(f => [
    f.key, fieldValue(f, own(values, f.key) ? values[f.key] : null, context),
  ]));
}
