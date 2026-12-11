// Conservative compatibility: cosmetic edits and new optional fields only.
// Existing validation/visibility changes require an explicit migration (F06.06).
import { isDeepStrictEqual } from "node:util";
const fields = (draft) =>
  new Map(draft.sections.flatMap((s) => s.fields.map((r) => [r.field.key, r])));
const semantic = (row) => {
  const { label: _label, ...field } = row.field;
  if (field.choices) field.choices = field.choices.map((c) => c.key).sort();
  return {
    field,
    ...(row.visibleWhen ? { visibleWhen: row.visibleWhen } : {}),
  };
};
export function diffStudioVersions(previous, next) {
  const old = fields(previous),
    current = fields(next),
    changes = [];
  for (const [key, row] of old) {
    const candidate = current.get(key);
    if (!candidate) changes.push({ key, kind: "removed", compatible: false });
    else if (!isDeepStrictEqual(semantic(row), semantic(candidate)))
      changes.push({ key, kind: "changed", compatible: false });
  }
  for (const [key, row] of current)
    if (!old.has(key))
      changes.push({ key, kind: "added", compatible: !row.field.required });
  return { compatible: changes.every((c) => c.compatible), changes };
}
