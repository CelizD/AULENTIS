import { SecurityError, validTenant, authorize } from "./store.mjs";

const definitions = Object.freeze({
  campuses: [],
  buildings: ["campus_id"],
  departments: ["campus_id", "parent_id", "building_id"],
  positions: ["department_id"],
});
const bad = () => new SecurityError(400, "INVALID_INPUT");
const missing = () => new SecurityError(404, "NOT_FOUND");
const conflict = () => new SecurityError(409, "ORGANIZATION_CONFLICT");
const validKind = (kind) => Object.hasOwn(definitions, kind);
const lock = (c, tenant) =>
  c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,80402))", [tenant]);

export async function organizationTree(c, actor) {
  authorize(actor, "organization.read");
  await lock(c, actor.institutionId);
  const result = {};
  for (const [kind, fields] of Object.entries(definitions)) {
    const rows = (
      await c.query(
        `SELECT id,name,active,revision,${fields.length ? fields.join(",") + "," : ""}created_at FROM aulentis.${kind} WHERE institution_id=$1 ORDER BY name,id LIMIT 1001`,
        [actor.institutionId],
      )
    ).rows;
    if (rows.length > 1000) throw new SecurityError(409, "ORGANIZATION_LIMIT");
    result[kind] = rows;
  }
  return result;
}

export async function mutateOrganization(c, actor, kind, input) {
  authorize(actor, "organization.write", true);
  if (!validKind(kind) || !input || !validTenant(input.id)) throw bad();
  const fields = definitions[kind];
  const creating = input.revision === undefined;
  const allowed = ["id", "name", "active", "revision", ...fields];
  if (
    Object.keys(input).some((key) => !allowed.includes(key)) ||
    typeof input.name !== "string" ||
    input.name.trim().length < 1 ||
    input.name.trim().length > 160 ||
    /[\u0000-\u001f\u007f]/.test(input.name) ||
    typeof input.active !== "boolean" ||
    (!creating &&
      (!Number.isSafeInteger(input.revision) ||
        input.revision < 1 ||
        input.revision >= 2147483647))
  )
    throw bad();
  const values = fields.map((field) => {
    const value = input[field] ?? null;
    if (value === null && ["parent_id", "building_id"].includes(field))
      return null;
    if (!validTenant(value)) throw bad();
    return value.toLowerCase();
  });
  const tenant = actor.institutionId,
    id = input.id.toLowerCase(),
    name = input.name.trim();
  await lock(c, tenant);
  const projection = ["id", "name", "active", "revision", ...fields].join(",");
  const previous = (
    await c.query(
      `SELECT ${projection} FROM aulentis.${kind} WHERE institution_id=$1 AND id=$2`,
      [tenant, id],
    )
  ).rows[0];
  if (creating && previous) {
    if (
      previous.revision === 1 &&
      previous.name === name &&
      previous.active === input.active &&
      fields.every((field, i) => previous[field] === values[i])
    )
      return previous;
    throw conflict();
  }
  if (!creating && !previous) throw missing();
  if (!creating && previous.revision !== input.revision) throw conflict();
  // Cross-tenant references and unknown identifiers are indistinguishable.
  const links = {
    campus_id: "campuses",
    parent_id: "departments",
    building_id: "buildings",
    department_id: "departments",
  };
  for (const [i, field] of fields.entries()) {
    if (
      values[i] &&
      !(
        await c.query(
          `SELECT 1 FROM aulentis.${links[field]} WHERE institution_id=$1 AND id=$2`,
          [tenant, values[i]],
        )
      ).rowCount
    )
      throw missing();
    if (
      !creating &&
      ["campus_id", "department_id"].includes(field) &&
      previous[field] !== values[i]
    )
      throw conflict();
  }
  let row;
  try {
    if (creating) {
      const columns = ["institution_id", "id", "name", "active", ...fields];
      row = (
        await c.query(
          `INSERT INTO aulentis.${kind}(${columns.join(",")}) VALUES(${columns.map((_, i) => "$" + (i + 1)).join(",")}) RETURNING ${projection}`,
          [tenant, id, name, input.active, ...values],
        )
      ).rows[0];
    } else {
      const mutable = fields.filter(
        (f) => !["campus_id", "department_id"].includes(f),
      );
      const params = [
        tenant,
        id,
        name,
        input.active,
        ...mutable.map((f) => values[fields.indexOf(f)]),
      ];
      row = (
        await c.query(
          `UPDATE aulentis.${kind} SET name=$3,active=$4,revision=revision+1${mutable.map((f, i) => "," + f + "=$" + (i + 5)).join("")} WHERE institution_id=$1 AND id=$2 RETURNING ${projection}`,
          params,
        )
      ).rows[0];
    }
  } catch (e) {
    if (["23505", "23514", "23503", "22023"].includes(e.code)) throw conflict();
    throw e;
  }
  const action = creating
    ? "created"
    : previous.active === row.active
      ? "updated"
      : row.active
        ? "reactivated"
        : "deactivated";
  await c.query(
    "INSERT INTO aulentis.organization_events(institution_id,actor_subject,kind,target_id,action,revision) VALUES($1,$2,$3,$4,$5,$6)",
    [tenant, actor.subject, kind, id, action, row.revision],
  );
  return row;
}
