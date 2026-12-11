import {
  access,
  allowsRecord,
  denied,
  projectRow,
  projectSchema,
  requireStudioActor,
  isAdmin,
  visibleFields,
  writable,
} from "./studio-permissions.mjs";
import { SecurityError, validTenant } from "./store.mjs";
import {
  validateStudioEntry,
  studioFields,
  viewGroups,
} from "../../domain/studio-records.mjs";
const invalid = () => new SecurityError(400, "INVALID_RECORD");
const missing = () => new SecurityError(404, "NOT_FOUND");
const conflict = (code = "RECORD_CONFLICT") => new SecurityError(409, code);
const columns =
  "record_id,revision,schema_revision,values_json,deleted,created_at,actor_subject";
const key = /^[a-z][a-z0-9_]{0,63}$/;
const uuid = (v) =>
  typeof v === "string" && validTenant(v) && v === v.toLowerCase();
async function schema(c, a, entity, revision = null) {
  const row = (
    await c.query(
      "SELECT revision,snapshot FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 AND state='published' AND ($3::integer IS NULL OR revision=$3) ORDER BY revision DESC LIMIT 1",
      [a.institutionId, entity, revision],
    )
  ).rows[0];
  if (!row) throw missing();
  return row;
}
async function latest(c, a, entity, id) {
  return (
    await c.query(
      `SELECT ${columns} FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 AND record_id=$3 ORDER BY revision DESC LIMIT 1`,
      [a.institutionId, entity, id],
    )
  ).rows[0];
}
async function active(c, a, entity) {
  return (
    (
      await c.query(
        "SELECT state FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 ORDER BY revision DESC LIMIT 1",
        [a.institutionId, entity],
      )
    ).rows[0]?.state !== "retired"
  );
}
export async function canonical(c, a, snapshot, raw) {
  if (
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    Buffer.byteLength(JSON.stringify(raw)) > 100000
  )
    throw invalid();
  const entities = new Set(),
    records = new Map();
  for (const field of studioFields(snapshot)) {
    if (field.type !== "relation") continue;
    const target = field.targetEntityId;
    if (!entities.has(target)) {
      await schema(c, a, target);
      entities.add(target);
    }
    const id = raw[field.key];
    if (uuid(id)) {
      const r = await latest(c, a, target, id);
      if (r && !r.deleted)
        records.set(target + ":" + id, {
          tenantId: a.institutionId,
          entityId: target,
          id,
        });
    }
  }
  try {
    return validateStudioEntry(snapshot, raw, {
      tenantId: a.institutionId,
      resolveEntity: (id) =>
        entities.has(id)
          ? { entityId: id, tenantId: a.institutionId }
          : undefined,
      resolveRecord: (entity, id) => records.get(entity + ":" + id),
    });
  } catch {
    throw invalid();
  }
}
export async function recordWrite(c, a, entity, id, operation, input) {
  requireStudioActor(a);
  if (
    !uuid(entity) ||
    !uuid(id) ||
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some(
      (k) =>
        ![
          "expectedRevision",
          ...(operation === "save" ? ["values"] : []),
        ].includes(k),
    ) ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0 ||
    input.expectedRevision >= 10000
  )
    throw invalid();
  const grant = await access(c, a, entity);
  if (
    !allowsRecord(grant, id) ||
    (grant &&
      (operation !== "save" ||
        input.expectedRevision === 0 ||
        !grant.write_fields.length))
  )
    throw denied();
  const previous = await latest(c, a, entity, id);
  if (grant && !previous) throw missing();
  if ((previous?.revision ?? 0) !== input.expectedRevision || previous?.deleted)
    throw conflict();
  let published,
    values,
    deleted = false;
  if (operation === "save") {
    if (!(await active(c, a, entity))) throw conflict("ENTITY_RETIRED");
    published = await schema(c, a, entity, previous?.schema_revision ?? null);
    let raw = input.values;
    if (grant) {
      const keys = writable(grant, published.snapshot);
      if (
        !raw ||
        typeof raw !== "object" ||
        Array.isArray(raw) ||
        !Object.keys(raw).length ||
        Object.keys(raw).some((k) => !keys.includes(k))
      )
        throw denied();
      raw = { ...previous.values_json, ...raw };
    }
    values = await canonical(c, a, published.snapshot, raw);
  } else if (operation === "delete" && previous) {
    published = { revision: previous.schema_revision };
    values = previous.values_json;
    deleted = true;
    // Current references are protected; previous revisions retain their historical references.
    const inbound = await c.query(
      `WITH current_rows AS (
    SELECT DISTINCT ON(entity_id,record_id) entity_id,record_id,schema_revision,values_json,deleted
    FROM aulentis.studio_record_revisions WHERE institution_id=$1 ORDER BY entity_id,record_id,revision DESC
  ) SELECT 1 FROM current_rows r JOIN aulentis.studio_versions s ON s.institution_id=$1 AND s.entity_id=r.entity_id AND s.revision=r.schema_revision
  CROSS JOIN LATERAL jsonb_array_elements(s.snapshot->'sections') section
  CROSS JOIN LATERAL jsonb_array_elements(section->'fields') f
  WHERE NOT r.deleted AND NOT (r.entity_id=$2::uuid AND r.record_id=$3::uuid) AND f->'field'->>'type'='relation'
  AND f->'field'->>'targetEntityId'=$2::uuid::text AND r.values_json->>(f->'field'->>'key')=$3::uuid::text LIMIT 1`,
      [a.institutionId, entity, id],
    );
    if (inbound.rowCount) throw conflict("RECORD_REFERENCED");
  } else throw missing();
  try {
    const saved = (
      await c.query(
        `INSERT INTO aulentis.studio_record_revisions(institution_id,entity_id,record_id,revision,schema_revision,values_json,deleted,actor_subject) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${columns}`,
        [
          a.institutionId,
          entity,
          id,
          input.expectedRevision + 1,
          published.revision,
          JSON.stringify(values),
          deleted,
          a.subject,
        ],
      )
    ).rows[0];
    return grant
      ? projectRow(grant, saved, visibleFields(grant, published.snapshot))
      : saved;
  } catch (e) {
    if (e.code === "P0605") throw conflict("STUDIO_QUOTA_EXCEEDED");
    throw e;
  }
}
export async function recordRead(c, a, entity, id, before) {
  requireStudioActor(a);
  if (
    !uuid(entity) ||
    !uuid(id) ||
    (before !== null &&
      (!/^[1-9][0-9]{0,4}$/.test(before) || Number(before) > 10001))
  )
    throw invalid();
  const grant = await access(c, a, entity);
  if (!allowsRecord(grant, id)) throw denied();
  const current = await latest(c, a, entity, id);
  if (!current) throw missing();
  // A newly granted field key may have meant something different before a migration.
  const epoch = grant
    ? Number(
        (
          await c.query(
            "SELECT coalesce(max(published_revision),0) AS epoch FROM aulentis.studio_migrations WHERE institution_id=$1 AND entity_id=$2",
            [a.institutionId, entity],
          )
        ).rows[0].epoch,
      )
    : 0;
  if (grant && current.schema_revision < epoch) throw denied();
  const rows = (
    await c.query(
      `SELECT ${columns} FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 AND record_id=$3 AND revision<$4 AND schema_revision >= $5 ORDER BY revision DESC LIMIT 51`,
      [
        a.institutionId,
        entity,
        id,
        before === null ? 10001 : Number(before),
        epoch,
      ],
    )
  ).rows;
  const snapshot = (await schema(c, a, entity, current.schema_revision))
    .snapshot;
  const keys = visibleFields(grant, snapshot);
  return {
    current: projectRow(grant, current, keys),
    schema: projectSchema(grant, snapshot),
    writableFields: writable(grant, snapshot),
    canDelete: !grant,
    history: rows.slice(0, 50).map((r) => projectRow(grant, r, keys)),
    nextBefore: rows.length > 50 ? rows[49].revision : null,
  };
}
export async function recordList(c, a, entity, query) {
  requireStudioActor(a);
  if (!uuid(entity)) throw invalid();
  const {
    view = "table",
    q = "",
    field = "",
    value = "",
    group = "",
    after = "",
    month = "",
    export: exportMode = "",
  } = query;
  if (
    !["table", "kanban", "calendar"].includes(view) ||
    q.length > 100 ||
    value.length > 2000 ||
    (after && !uuid(after)) ||
    (field && !key.test(field)) ||
    (group && !key.test(group)) ||
    (!field && value) ||
    (month && (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || view !== "calendar"))
  )
    throw invalid();
  const grant = await access(c, a, entity);
  if (exportMode && (exportMode !== "1" || (grant && !grant.can_export)))
    throw denied();
  const published = await schema(c, a, entity),
    keys = visibleFields(grant, published.snapshot),
    fields = studioFields(published.snapshot).filter((f) =>
      keys.includes(f.key),
    ),
    filter = fields.find((f) => f.key === field);
  if (
    field &&
    (!filter ||
      ![
        "text",
        "integer",
        "decimal",
        "date",
        "boolean",
        "enum",
        "relation",
      ].includes(filter.type))
  )
    throw invalid();
  const type = view === "kanban" ? "enum" : view === "calendar" ? "date" : null;
  const grouping = type
    ? group
      ? fields.find((f) => f.key === group && f.type === type)
      : fields.find((f) => f.type === type)
    : null;
  if (group && !grouping) throw invalid();
  const records = (
    await c.query(
      `WITH current_rows AS (
 SELECT DISTINCT ON(record_id) ${columns} FROM aulentis.studio_record_revisions
 WHERE institution_id=$1 AND entity_id=$2 AND ($3::uuid IS NULL OR record_id>$3) AND ($9::uuid[] IS NULL OR record_id=ANY($9)) ORDER BY record_id,revision DESC
 ) SELECT * FROM current_rows WHERE NOT deleted AND ($4='' OR EXISTS (SELECT 1 FROM jsonb_each_text(values_json) j WHERE ($10::text[] IS NULL OR j.key=ANY($10)) AND strpos(lower(j.value),lower($4))>0))
 AND ($5='' OR values_json->>($5::text)=$6)
 AND ($7='' OR left(values_json->>($8::text),7)=$7) ORDER BY record_id LIMIT 51`,
      [
        a.institutionId,
        entity,
        after || null,
        q,
        field,
        value,
        month,
        grouping?.key ?? "",
        grant?.record_ids ?? null,
        grant ? keys : null,
      ],
    )
  ).rows;
  const items = records.slice(0, 50).map((r) => projectRow(grant, r, keys));
  if (exportMode)
    await c.query(
      "INSERT INTO aulentis.security_events(institution_id,actor_subject,action) VALUES($1,$2,'studio.export')",
      [a.institutionId, a.subject],
    );
  return {
    schema: projectSchema(grant, published.snapshot),
    canCreate: !grant,
    canExport: !grant || grant.can_export,
    schemaRevision: published.revision,
    active: await active(c, a, entity),
    items,
    nextAfter: records.length > 50 ? items[49].record_id : null,
    view,
    groupField: grouping?.key ?? null,
    groups: type ? viewGroups(items, grouping, view) : [],
  };
}
export async function recordCatalog(c, a, after) {
  requireStudioActor(a);
  if (after !== null && !uuid(after)) throw invalid();
  const rows = (
    await c.query(
      `SELECT DISTINCT ON(entity_id) entity_id,revision,snapshot->>'name' AS name
 FROM aulentis.studio_versions WHERE institution_id=$1 AND state='published' AND ($2::uuid IS NULL OR entity_id>$2) AND ($3::boolean OR EXISTS (SELECT 1 FROM aulentis.studio_grants g JOIN aulentis.memberships m USING(institution_id,subject) WHERE g.institution_id=$1 AND g.entity_id=studio_versions.entity_id AND g.subject=$4 AND g.role=$5 AND m.revision=g.membership_revision AND cardinality(g.read_fields)>0))
 ORDER BY entity_id,revision DESC LIMIT 51`,
      [a.institutionId, after, isAdmin(a), a.subject, a.role],
    )
  ).rows;
  return {
    items: rows.slice(0, 50),
    nextAfter: rows.length > 50 ? rows[49].entity_id : null,
  };
}
