import { authorize, SecurityError } from "./store.mjs";

const fields = [
  "locale",
  "timezone",
  "currency",
  "brand_name",
  "primary_color",
  "secondary_color",
  "campus_label",
  "department_label",
  "week_start",
  "holidays",
];
const defaults = {
  version: 0,
  locale: "es-MX",
  timezone: "UTC",
  currency: "MXN",
  brand_name: "AULENTIS",
  primary_color: "#2455A4",
  secondary_color: "#334155",
  campus_label: "Campus",
  department_label: "Departamento",
  week_start: 1,
  holidays: [],
  created_at: null,
  actor_subject: null,
};
const bad = () => new SecurityError(400, "INVALID_SETTINGS");
const plain = (v, max) =>
  typeof v === "string" &&
  v.length >= 1 &&
  v.length <= max &&
  v.trim() === v &&
  !/[<>\u0000-\u001f\u007f]/.test(v);
const color = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const date = (v) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const parsed = new Date(v + "T00:00:00Z");
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === v;
};

export function validateSettings(input) {
  if (
    !input ||
    Object.keys(input).length !== fields.length + 1 ||
    Object.keys(input).some((k) => k !== "version" && !fields.includes(k)) ||
    !Number.isSafeInteger(input.version) ||
    input.version < 0 ||
    input.version >= 2147483647 ||
    !["es-MX", "en-US"].includes(input.locale) ||
    !["MXN", "USD"].includes(input.currency) ||
    !plain(input.timezone, 100) ||
    !plain(input.brand_name, 120) ||
    !color(input.primary_color) ||
    !color(input.secondary_color) ||
    !plain(input.campus_label, 60) ||
    !plain(input.department_label, 60) ||
    !Number.isInteger(input.week_start) ||
    input.week_start < 1 ||
    input.week_start > 7 ||
    !Array.isArray(input.holidays) ||
    input.holidays.length > 50 ||
    !input.holidays.every(date) ||
    new Set(input.holidays).size !== input.holidays.length
  )
    throw bad();
  return { ...input, holidays: [...input.holidays].sort() };
}

const columns =
  "version,locale,timezone,currency,brand_name,primary_color,secondary_color,campus_label,department_label,week_start,holidays,created_at,actor_subject";
export async function currentSettings(c, a) {
  const result = await c.query(
    "SELECT " +
      columns +
      " FROM aulentis.institution_settings WHERE institution_id=$1 ORDER BY version DESC LIMIT 1",
    [a.institutionId],
  );
  return result.rows[0] ?? { ...defaults };
}

export async function settingsHistory(c, a, before) {
  authorize(a, "settings.history");
  if (!Number.isInteger(before) || before < 1 || before > 2147483647)
    throw bad();
  return (
    await c.query(
      "SELECT " +
        columns +
        " FROM aulentis.institution_settings WHERE institution_id=$1 AND version<$2 ORDER BY version DESC LIMIT 50",
      [a.institutionId, before],
    )
  ).rows;
}

export async function updateSettings(c, a, input) {
  authorize(a, "settings.write", true);
  const next = validateSettings(input);
  if (
    !(
      await c.query(
        "SELECT 1 FROM pg_timezone_names WHERE name=$1 AND (name LIKE '%/%' OR name='UTC')",
        [next.timezone],
      )
    ).rowCount
  )
    throw bad();
  const current = await currentSettings(c, a);
  if (current.version !== next.version)
    throw new SecurityError(409, "SETTINGS_CONFLICT");
  return (
    await c.query(
      "INSERT INTO aulentis.institution_settings(institution_id,version,locale,timezone,currency,brand_name,primary_color,secondary_color,campus_label,department_label,week_start,holidays,actor_subject) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING " +
        columns,
      [
        a.institutionId,
        next.version + 1,
        next.locale,
        next.timezone,
        next.currency,
        next.brand_name,
        next.primary_color,
        next.secondary_color,
        next.campus_label,
        next.department_label,
        next.week_start,
        JSON.stringify(next.holidays),
        a.subject,
      ],
    )
  ).rows[0];
}
