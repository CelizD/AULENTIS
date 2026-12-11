// Canonical validation is shared with Studio; only staging metadata is written.
import { previewStudioDraft } from "../../domain/studio-editor.mjs";
import { studioFields } from "../../domain/studio-records.mjs";
import { SecurityError } from "./store.mjs";
export function naturalKey(values, keys) {
  if (
    keys.some(
      (k) =>
        values[k] === undefined ||
        values[k] === null ||
        (typeof values[k] === "string" && !values[k].trim()),
    )
  )
    return null;
  return JSON.stringify(keys.map((k) => values[k]));
}
export function validateNaturalKeys(snapshot, mapping, keys) {
  const fields = studioFields(snapshot);
  if (
    keys.some((k) => {
      const f = fields.find((f) => f.key === k);
      return (
        !f ||
        !["text", "integer", "decimal", "date", "boolean", "enum"].includes(
          f.type,
        ) ||
        !f.required ||
        !mapping.columns.some((c) => c.field === k)
      );
    })
  )
    throw new SecurityError(400, "INVALID_NATURAL_KEY");
}
export function exactMoney(value, currency) {
  if (
    typeof value !== "string" ||
    !/^-?(0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value)
  )
    throw new Error("INVALID_MONEY");
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  const minor =
    (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))) *
    (negative ? -1n : 1n);
  if (
    minor > BigInt(Number.MAX_SAFE_INTEGER) ||
    minor < BigInt(Number.MIN_SAFE_INTEGER)
  )
    throw new Error("INVALID_MONEY");
  return { amountMinor: Number(minor), currency };
}
export function validateStagedRows(
  snapshot,
  mapping,
  options,
  source,
  context,
  existing,
) {
  validateNaturalKeys(snapshot, mapping, options.naturalKeys);
  const fields = studioFields(snapshot),
    column = new Map(mapping.columns.map((c) => [c.field, c.column]));
  const rows = [],
    errors = [],
    seen = new Map(),
    matches = new Map();
  for (const record of existing) {
    const key = naturalKey(record.key_values, options.naturalKeys);
    if (key !== null) {
      const list = matches.get(key) ?? [];
      list.push(record);
      matches.set(key, list);
    }
  }
  for (const input of source.rows) {
    const rowErrors = [...input.errors];
    const issue = (field, code) =>
      rowErrors.push({
        row: input.row,
        column: column.get(field) ?? 0,
        field,
        code,
      });
    const raw = { ...input.values };
    for (const field of fields) {
      if (field.type === "money" && Object.hasOwn(raw, field.key)) {
        try {
          raw[field.key] = exactMoney(raw[field.key], field.currency);
        } catch {
          delete raw[field.key];
          issue(field.key, "INVALID_MONEY");
        }
      }
    }
    const preview = previewStudioDraft(snapshot, raw, context);
    for (const [field, code] of Object.entries(preview.errors))
      if (!rowErrors.some((e) => e.field === field)) issue(field, code);
    for (const field of Object.keys(raw))
      if (!preview.visibleKeys.includes(field)) issue(field, "HIDDEN_FIELD");
    const key = naturalKey(preview.values, options.naturalKeys);
    if (key === null) issue(options.naturalKeys[0], "MISSING_NATURAL_KEY");
    const result = {
      row: input.row,
      values: preview.values,
      action: "insert",
      target: null,
      rowErrors,
    };
    // Even an invalid source row with a complete natural key makes all its duplicates ambiguous.
    if (key !== null) {
      const list = seen.get(key) ?? [];
      list.push(result);
      seen.set(key, list);
      const found = matches.get(key) ?? [];
      if (found.length > 1) issue(options.naturalKeys[0], "AMBIGUOUS_TARGET");
      else if (found.length === 1) {
        if (options.strategy === "reject")
          issue(options.naturalKeys[0], "DUPLICATE_TARGET");
        else if (found[0].schema_revision !== mapping.schemaRevision)
          issue(options.naturalKeys[0], "STALE_TARGET_SCHEMA");
        else {
          result.action = "update";
          result.target = {
            id: found[0].record_id,
            revision: found[0].revision,
          };
        }
      }
    }
    rows.push(result);
  }
  for (const list of seen.values())
    if (list.length > 1)
      for (const r of list)
        r.rowErrors.push({
          row: r.row,
          column: column.get(options.naturalKeys[0]) ?? 0,
          field: options.naturalKeys[0],
          code: "DUPLICATE_SOURCE",
        });
  const valid = [];
  for (const r of rows) {
    if (r.rowErrors.length) errors.push(...r.rowErrors);
    else {
      const { rowErrors, ...entry } = r;
      valid.push(entry);
    }
  }
  return {
    total: rows.length,
    valid: valid.length,
    invalid: rows.length - valid.length,
    skipped: source.skipped,
    rows: valid,
    errors: errors.map((e) => ({ ...e, sheet: mapping.sheet })),
  };
}
