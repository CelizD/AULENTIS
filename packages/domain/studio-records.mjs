import { previewStudioDraft } from "./studio-editor.mjs";
import { StudioValidationError } from "./studio.mjs";
// Shared server/importer contract; unlike preview, never silently discard submitted hidden data.
export function validateStudioEntry(snapshot, raw, context) {
  const result = previewStudioDraft(snapshot, raw, context);
  if (Object.keys(result.errors).length)
    throw new StudioValidationError("INVALID_RECORD", "values");
  if (Object.keys(raw).some((k) => !result.visibleKeys.includes(k)))
    throw new StudioValidationError("HIDDEN_FIELD", "values");
  return result.values;
}
export function studioFields(snapshot) {
  return snapshot.sections.flatMap((s) => s.fields.map((r) => r.field));
}
export function viewGroups(records, field, view) {
  const groups = new Map();
  for (const row of records) {
    const value = field && row.values_json[field.key];
    const key = typeof value === "string" ? value : "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  if (view === "kanban" && field)
    for (const choice of field.choices)
      if (!groups.has(choice.key)) groups.set(choice.key, []);
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, items]) => ({
      key,
      label:
        field?.choices?.find((c) => c.key === key)?.label ??
        (key || "Sin asignar"),
      items,
    }));
}
