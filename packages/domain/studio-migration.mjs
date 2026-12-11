// Declarative mapping only: copy an existing field or supply a literal.
export function validateMapping(snapshot, mapping) {
  const fields = snapshot.sections.flatMap((s) =>
    s.fields.map((r) => r.field.key),
  );
  if (
    !mapping ||
    typeof mapping !== "object" ||
    Array.isArray(mapping) ||
    Object.keys(mapping).some((k) => !fields.includes(k))
  )
    throw new Error("INVALID_MAPPING");
  for (const rule of Object.values(mapping)) {
    if (
      !rule ||
      typeof rule !== "object" ||
      Array.isArray(rule) ||
      Object.keys(rule).length !== 1 ||
      !(
        Object.hasOwn(rule, "literal") ||
        (Object.hasOwn(rule, "from") &&
          typeof rule.from === "string" &&
          /^[a-z][a-z0-9_]{0,63}$/.test(rule.from))
      )
    )
      throw new Error("INVALID_MAPPING");
  }
}
export function mapRecord(mapping, values, sourceKeys) {
  const out = [];
  for (const [key, rule] of Object.entries(mapping)) {
    if (Object.hasOwn(rule, "from")) {
      if (!sourceKeys.includes(rule.from)) throw new Error("INVALID_MAPPING");
      if (Object.hasOwn(values, rule.from)) out.push([key, values[rule.from]]);
    } else out.push([key, rule.literal]);
  }
  return Object.fromEntries(out);
}
