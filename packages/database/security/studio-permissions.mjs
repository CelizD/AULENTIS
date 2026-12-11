import { authorize, SecurityError, validTenant } from "./store.mjs";
import { validSubject } from "./memberships.mjs";
import { studioFields } from "../../domain/studio-records.mjs";
export const denied = () => new SecurityError(403, "ACCESS_DENIED");
const invalid = () => new SecurityError(400, "INVALID_GRANT");
export const isAdmin = (a) => a.role === "admin" && a.mfa;
export const delegatedRoles = ["designer", "reviewer", "requester", "auditor"];
export function requireStudioActor(a) {
  if (!a.mfa || (!isAdmin(a) && !delegatedRoles.includes(a.role)))
    throw denied();
}
export async function access(c, a, entity) {
  requireStudioActor(a);
  if (isAdmin(a)) return null;
  const g = (
    await c.query(
      "SELECT g.* FROM aulentis.studio_grants g JOIN aulentis.memberships m USING(institution_id,subject) WHERE g.institution_id=$1 AND g.entity_id=$2 AND g.subject=$3 AND g.role=$4 AND m.revision=g.membership_revision AND cardinality(g.read_fields)>0",
      [a.institutionId, entity, a.subject, a.role],
    )
  ).rows[0];
  if (!g) throw denied();
  return g;
}
export function allowsRecord(g, id) {
  return !g || g.record_ids === null || g.record_ids.includes(id);
}
// Relations, attachments and conditional fields can reveal hidden controller/target data;
// delegated access intentionally excludes them until dependent ACLs are implemented.
export function safeFields(snapshot) {
  return snapshot.sections
    .flatMap((s) => s.fields)
    .filter(
      (r) =>
        !r.visibleWhen && !["relation", "attachment"].includes(r.field.type),
    )
    .map((r) => r.field.key);
}
export function visibleFields(g, snapshot) {
  return g
    ? safeFields(snapshot).filter((k) => g.read_fields.includes(k))
    : studioFields(snapshot).map((f) => f.key);
}
export function projectSchema(g, snapshot) {
  if (!g) return snapshot;
  const keys = visibleFields(g, snapshot);
  return {
    ...snapshot,
    sections: snapshot.sections
      .map((s) => ({
        ...s,
        fields: s.fields.filter((r) => keys.includes(r.field.key)),
      }))
      .filter((s) => s.fields.length),
  };
}
export function projectRow(g, row, keys) {
  if (!g) return row;
  return {
    ...row,
    actor_subject: "",
    values_json: Object.fromEntries(
      Object.entries(row.values_json).filter(([k]) => keys.includes(k)),
    ),
  };
}
export function writable(g, snapshot) {
  if (!g) return studioFields(snapshot).map((f) => f.key);
  const rows = snapshot.sections.flatMap((s) => s.fields);
  // Do not allow a delegated edit to alter visibility or resolve a hidden relation.
  if (
    rows.some(
      (r) => r.visibleWhen || ["relation", "attachment"].includes(r.field.type),
    )
  )
    return [];
  return visibleFields(g, snapshot).filter((k) => g.write_fields.includes(k));
}
export async function manageGrant(c, a, entity, input) {
  authorize(a, "studio.manage", true);
  if (!validTenant(entity)) throw invalid();
  if (input === null)
    return {
      items: (
        await c.query(
          "SELECT subject,role,record_ids,read_fields,write_fields,can_export,revision,membership_revision FROM aulentis.studio_grants WHERE institution_id=$1 AND entity_id=$2 ORDER BY subject LIMIT 1000",
          [a.institutionId, entity],
        )
      ).rows,
    };
  const {
    subject,
    role,
    recordIds,
    readFields,
    writeFields,
    canExport,
    expectedRevision,
  } = input;
  const fields = (v) =>
    Array.isArray(v) &&
    v.length <= 40 &&
    new Set(v).size === v.length &&
    v.every((k) => typeof k === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(k));
  if (
    Object.keys(input).some(
      (k) =>
        ![
          "subject",
          "role",
          "recordIds",
          "readFields",
          "writeFields",
          "canExport",
          "expectedRevision",
        ].includes(k),
    ) ||
    !validSubject(subject) ||
    !delegatedRoles.includes(role) ||
    !(
      recordIds === null ||
      (Array.isArray(recordIds) &&
        recordIds.length <= 1000 &&
        new Set(recordIds).size === recordIds.length &&
        recordIds.every((id) => validTenant(id) && id === id.toLowerCase()))
    ) ||
    !fields(readFields) ||
    !fields(writeFields) ||
    writeFields.some((k) => !readFields.includes(k)) ||
    (["reviewer", "auditor"].includes(role) && writeFields.length) ||
    typeof canExport !== "boolean" ||
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 0 ||
    expectedRevision >= 10000
  )
    throw invalid();
  const schema = (
    await c.query(
      "SELECT snapshot FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 AND state='published' ORDER BY revision DESC LIMIT 1",
      [a.institutionId, entity],
    )
  ).rows[0];
  if (
    !schema ||
    readFields.some((k) => !safeFields(schema.snapshot).includes(k)) ||
    writeFields.some(
      (k) =>
        !writable(
          { read_fields: readFields, write_fields: writeFields },
          schema.snapshot,
        ).includes(k),
    )
  )
    throw invalid();
  const member = (
    await c.query(
      "SELECT role,revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND active",
      [a.institutionId, subject],
    )
  ).rows[0];
  if (!member || member.role !== role) throw invalid();
  if (
    recordIds?.length &&
    Number(
      (
        await c.query(
          "SELECT count(DISTINCT record_id) AS n FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 AND record_id=ANY($3::uuid[])",
          [a.institutionId, entity, recordIds],
        )
      ).rows[0].n,
    ) !== recordIds.length
  )
    throw invalid();
  const prior = (
    await c.query(
      "SELECT revision FROM aulentis.studio_grants WHERE institution_id=$1 AND entity_id=$2 AND subject=$3",
      [a.institutionId, entity, subject],
    )
  ).rows[0];
  if ((prior?.revision ?? 0) !== expectedRevision)
    throw new SecurityError(409, "GRANT_CONFLICT");
  const result = await c.query(
    `INSERT INTO aulentis.studio_grants(institution_id,entity_id,subject,role,record_ids,read_fields,write_fields,can_export,revision,membership_revision) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
  ON CONFLICT(institution_id,entity_id,subject) DO UPDATE SET role=excluded.role,record_ids=excluded.record_ids,read_fields=excluded.read_fields,write_fields=excluded.write_fields,can_export=excluded.can_export,revision=excluded.revision,membership_revision=excluded.membership_revision RETURNING revision`,
    [
      a.institutionId,
      entity,
      subject,
      role,
      recordIds,
      readFields,
      writeFields,
      canExport,
      expectedRevision + 1,
      member.revision,
    ],
  );
  await c.query(
    "INSERT INTO aulentis.security_events(institution_id,actor_subject,action) VALUES($1,$2,'studio.grant.changed')",
    [a.institutionId, a.subject],
  );
  return { revision: result.rows[0].revision };
}
