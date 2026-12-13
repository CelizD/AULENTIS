import { createHash } from "node:crypto";
import { SecurityError, validTenant } from "./store.mjs";
import {
  access,
  visibleFields,
  requireStudioActor,
} from "./studio-permissions.mjs";
import { studioFields } from "../../domain/studio-records.mjs";
import { recordList } from "./studio-records.mjs";

export const EXPORT_ROWS = 100;
export const EXPORT_BYTES = 2 * 1024 * 1024;
const RAW_BYTES = 1024 * 1024;
const keyPattern = /^[a-z][a-z0-9_]{0,63}$/;
const scalar = new Set([
  "text",
  "integer",
  "decimal",
  "money",
  "date",
  "boolean",
  "enum",
]);
const obj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const uuid = (v) => validTenant(v) && v === v.toLowerCase();
const bad = () => new SecurityError(400, "INVALID_EXPORT");
const denied = () => new SecurityError(403, "ACCESS_DENIED");
const stale = () => new SecurityError(409, "STALE_EXPORT");
const missing = () => new SecurityError(404, "NOT_FOUND");
const limit = () => new SecurityError(409, "EXPORT_LIMIT");
const sha = (value) => createHash("sha256").update(value).digest("hex");

export function exportRequest(input) {
  if (
    !obj(input) ||
    Object.keys(input).some(
      (k) =>
        ![
          "entityId",
          "idempotencyKey",
          "format",
          "locale",
          "fields",
          "filter",
        ].includes(k),
    ) ||
    !uuid(input.entityId) ||
    !uuid(input.idempotencyKey) ||
    !["csv", "xlsx"].includes(input.format) ||
    !["es-MX", "en-US"].includes(input.locale)
  )
    throw bad();
  const fields = input.fields ?? null;
  if (
    fields !== null &&
    (!Array.isArray(fields) ||
      fields.length < 1 ||
      fields.length > 40 ||
      new Set(fields).size !== fields.length ||
      fields.some((k) => typeof k !== "string" || !keyPattern.test(k)))
  )
    throw bad();
  const f = input.filter ?? {};
  if (
    !obj(f) ||
    Object.keys(f).some((k) => !["q", "field", "value"].includes(k))
  )
    throw bad();
  const filter = { q: f.q ?? "", field: f.field ?? "", value: f.value ?? "" };
  if (
    typeof filter.q !== "string" ||
    filter.q.length > 100 ||
    typeof filter.field !== "string" ||
    (filter.field && !keyPattern.test(filter.field)) ||
    typeof filter.value !== "string" ||
    filter.value.length > 2000 ||
    (!filter.field && filter.value) ||
    Object.values(filter).some((v) => v.includes("\0"))
  )
    throw bad();
  return {
    entityId: input.entityId,
    idempotencyKey: input.idempotencyKey,
    format: input.format,
    locale: input.locale,
    fields,
    filter,
  };
}

async function policy(c, a, entity) {
  requireStudioActor(a);
  const grant = await access(c, a, entity);
  if (grant && !grant.can_export) throw denied();
  const member = (
    await c.query(
      "SELECT m.revision FROM aulentis.memberships m JOIN aulentis.institutions i ON i.id=m.institution_id WHERE m.institution_id=$1 AND m.subject=$2 AND m.role=$3 AND m.active AND i.active",
      [a.institutionId, a.subject, a.role],
    )
  ).rows[0];
  if (!member) throw denied();
  const published = (
    await c.query(
      "SELECT revision,snapshot FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 AND state='published' ORDER BY revision DESC LIMIT 1",
      [a.institutionId, entity],
    )
  ).rows[0];
  const current = (
    await c.query(
      "SELECT state FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 ORDER BY revision DESC LIMIT 1",
      [a.institutionId, entity],
    )
  ).rows[0];
  if (!published || !current) throw missing();
  if (current.state === "retired") throw stale();
  const keys = visibleFields(grant, published.snapshot);
  const fields = studioFields(published.snapshot).filter(
    (f) => keys.includes(f.key) && scalar.has(f.type),
  );
  return {
    member: member.revision,
    grant,
    revision: published.revision,
    fields,
  };
}

function selectedFields(p, keys) {
  const selected = keys.map((k) => p.fields.find((f) => f.key === k));
  if (!selected.length || selected.some((f) => !f)) throw denied();
  return selected;
}

function checkPolicy(p, j) {
  if (
    p.member !== j.membership_revision ||
    (p.grant?.revision ?? null) !== j.grant_revision ||
    p.revision !== j.schema_revision
  )
    throw stale();
  return selectedFields(p, j.fields);
}

function present(j) {
  return {
    id: j.id,
    entity_id: j.entity_id,
    schema_revision: j.schema_revision,
    format: j.format,
    locale: j.locale,
    fields: j.fields,
    row_count: j.row_count,
    state: j.expired ? "expired" : j.state,
    error_code: j.expired ? null : j.error_code,
    created_at: j.created_at,
    expires_at: j.expires_at,
    artifact_hash: j.expired ? null : j.artifact_hash,
  };
}

const metadata =
  "id,entity_id,schema_revision,actor_subject,session_hash,membership_revision,grant_revision,idempotency_key,request_hash,format,locale,fields,record_refs,row_count,state,error_code,artifact_hash,created_at,expires_at,(expires_at<=now()) AS expired";

async function expire(c, tenant) {
  await c.query(
    "UPDATE aulentis.export_jobs SET state='expired',artifact=NULL,artifact_hash=NULL,error_code=NULL WHERE institution_id=$1 AND state IN ('queued','ready','failed') AND expires_at<=now()",
    [tenant],
  );
}

export async function enqueueExport(c, a, sessionHash, input) {
  const r = exportRequest(input);
  const p = await policy(c, a, r.entityId);
  const fields = r.fields ?? p.fields.map((f) => f.key);
  selectedFields(p, fields);
  if (r.filter.field && !p.fields.some((f) => f.key === r.filter.field))
    throw bad();
  const requestHash = sha(JSON.stringify(r));
  const previous = (
    await c.query(
      `SELECT ${metadata} FROM aulentis.export_jobs WHERE institution_id=$1 AND actor_subject=$2 AND idempotency_key=$3`,
      [a.institutionId, a.subject, r.idempotencyKey],
    )
  ).rows[0];
  if (previous) {
    if (
      previous.request_hash !== requestHash ||
      previous.session_hash !== sessionHash
    )
      throw new SecurityError(409, "EXPORT_IDEMPOTENCY_CONFLICT");
    checkPolicy(p, previous);
    return present(previous);
  }
  await expire(c, a.institutionId);
  const refs = [];
  let after = "",
    rawBytes = 0;
  do {
    const page = await recordList(c, a, r.entityId, {
      view: "table",
      ...r.filter,
      after,
    });
    if (!page.canExport || !page.active || page.schemaRevision !== p.revision)
      throw stale();
    for (const row of page.items) {
      if (row.schema_revision !== p.revision) throw stale();
      refs.push({ id: row.record_id, revision: row.revision });
      rawBytes += Buffer.byteLength(
        JSON.stringify(
          Object.fromEntries(
            fields.map((k) => [k, row.values_json[k] ?? null]),
          ),
        ),
      );
      if (refs.length > EXPORT_ROWS || rawBytes > RAW_BYTES) throw limit();
    }
    after = page.nextAfter ?? "";
  } while (after);
  let j;
  try {
    j = (
      await c.query(
        `INSERT INTO aulentis.export_jobs(institution_id,entity_id,schema_revision,actor_subject,session_hash,membership_revision,grant_revision,idempotency_key,request_hash,format,locale,fields,record_refs,row_count)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING ${metadata}`,
        [
          a.institutionId,
          r.entityId,
          p.revision,
          a.subject,
          sessionHash,
          p.member,
          p.grant?.revision ?? null,
          r.idempotencyKey,
          requestHash,
          r.format,
          r.locale,
          fields,
          JSON.stringify(refs),
          refs.length,
        ],
      )
    ).rows[0];
  } catch (e) {
    if (e.code === "P0706") throw limit();
    throw e;
  }
  return present(j);
}

async function ownedJob(c, a, sessionHash, id) {
  requireStudioActor(a);
  if (!uuid(id)) throw bad();
  const j = (
    await c.query(
      `SELECT ${metadata} FROM aulentis.export_jobs WHERE institution_id=$1 AND id=$2 AND actor_subject=$3 AND session_hash=$4`,
      [a.institutionId, id, a.subject, sessionHash],
    )
  ).rows[0];
  if (!j) throw missing();
  const p = await policy(c, a, j.entity_id);
  const fields = checkPolicy(p, j);
  return { j, p, fields };
}

async function rowsFor(c, tenant, j, p) {
  // All refs were authorized against the filtered current view at enqueue. Recheck
  // exact active revisions, record ACL and field policy before generation and download.
  const refs = j.record_refs;
  if (
    !Array.isArray(refs) ||
    refs.length !== j.row_count ||
    refs.length > EXPORT_ROWS ||
    refs.some(
      (r) => !uuid(r.id) || !Number.isSafeInteger(r.revision) || r.revision < 1,
    ) ||
    new Set(refs.map((r) => r.id)).size !== refs.length
  )
    throw stale();
  if (
    p.grant &&
    p.grant.record_ids !== null &&
    refs.some((r) => !p.grant.record_ids.includes(r.id))
  )
    throw denied();
  const current = (
    await c.query(
      `SELECT DISTINCT ON(record_id) record_id,revision,schema_revision,deleted,values_json
   FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 AND record_id=ANY($3::uuid[]) ORDER BY record_id,revision DESC`,
      [tenant, j.entity_id, refs.map((r) => r.id)],
    )
  ).rows;
  const map = new Map(current.map((r) => [r.record_id, r]));
  let bytes = 0;
  return refs.map((ref) => {
    const row = map.get(ref.id);
    if (
      !row ||
      row.deleted ||
      row.revision !== ref.revision ||
      row.schema_revision !== j.schema_revision
    )
      throw stale();
    const values = Object.fromEntries(
      j.fields.map((key) => [key, row.values_json[key] ?? null]),
    );
    bytes += Buffer.byteLength(JSON.stringify(values));
    if (bytes > RAW_BYTES) throw limit();
    return values;
  });
}

export async function exportStatus(c, a, sessionHash, id) {
  const { j } = await ownedJob(c, a, sessionHash, id);
  return present(j);
}

export async function downloadExport(c, a, sessionHash, id, requestId) {
  if (!validTenant(requestId)) throw bad();
  const { j, p } = await ownedJob(c, a, sessionHash, id);
  if (j.expired || j.state !== "ready")
    throw new SecurityError(409, "EXPORT_NOT_READY");
  await rowsFor(c, a.institutionId, j, p);
  const artifact = (
    await c.query(
      "SELECT artifact FROM aulentis.export_jobs WHERE institution_id=$1 AND id=$2",
      [a.institutionId, id],
    )
  ).rows[0]?.artifact;
  if (
    !Buffer.isBuffer(artifact) ||
    artifact.length > EXPORT_BYTES ||
    sha(artifact) !== j.artifact_hash
  )
    throw stale();
  try {
    await c.query(
      "INSERT INTO aulentis.export_downloads(institution_id,job_id,actor_subject,request_id) VALUES($1,$2,$3,$4)",
      [a.institutionId, id, a.subject, requestId],
    );
  } catch (e) {
    if (e.code === "P0706") throw limit();
    throw e;
  }
  await c.query(
    "INSERT INTO aulentis.security_events(institution_id,actor_subject,action) VALUES($1,$2,'studio.export')",
    [a.institutionId, a.subject],
  );
  return { format: j.format, artifact, sha256: j.artifact_hash };
}

// Worker runs only for an explicitly configured sandbox tenant. There is no global
// queue scan or RLS bypass. The same tenant lock serializes selection and generation.
export async function processExport(pool, tenant, serialize) {
  if (!uuid(tenant)) throw bad();
  const c = await pool.connect();
  let discard = false;
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('app.institution_id',$1,true)", [tenant]);
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,80402))", [
      tenant,
    ]);
    await expire(c, tenant);
    const j = (
      await c.query(
        `SELECT ${metadata} FROM aulentis.export_jobs WHERE institution_id=$1 AND state='queued' AND expires_at>now() ORDER BY created_at,id LIMIT 1 FOR UPDATE`,
        [tenant],
      )
    ).rows[0];
    if (!j) {
      await c.query("COMMIT");
      return false;
    }
    await c.query("SAVEPOINT export_generation");
    try {
      const actor = (
        await c.query(
          `SELECT m.role,s.mfa,s.subject FROM aulentis.sessions s JOIN aulentis.memberships m USING(institution_id,subject) JOIN aulentis.institutions i ON i.id=s.institution_id
      WHERE s.institution_id=$1 AND s.token_hash=$2 AND s.subject=$3 AND s.mfa AND s.revoked_at IS NULL AND s.expires_at>now() AND m.active AND i.active FOR UPDATE OF s,m`,
          [tenant, j.session_hash, j.actor_subject],
        )
      ).rows[0];
      if (!actor) throw stale();
      const p = await policy(
        c,
        { ...actor, institutionId: tenant },
        j.entity_id,
      );
      const fields = checkPolicy(p, j);
      const rows = await rowsFor(c, tenant, j, p);
      let artifact;
      try {
        artifact = await serialize({
          format: j.format,
          locale: j.locale,
          fields,
          rows,
        });
      } catch (e) {
        if (e?.message === "EXPORT_LIMIT") throw limit();
        throw new SecurityError(409, "GENERATION_FAILED");
      }
      if (
        !Buffer.isBuffer(artifact) ||
        !artifact.length ||
        artifact.length > EXPORT_BYTES
      )
        throw limit();
      await c.query(
        "UPDATE aulentis.export_jobs SET state='ready',artifact=$3,artifact_hash=$4 WHERE institution_id=$1 AND id=$2",
        [tenant, j.id, artifact, sha(artifact)],
      );
    } catch (e) {
      if (!(e instanceof SecurityError)) throw e;
      await c.query("ROLLBACK TO SAVEPOINT export_generation");
      const code = ["EXPORT_LIMIT", "GENERATION_FAILED"].includes(e.message)
        ? e.message
        : "STALE_EXPORT";
      await c.query(
        "UPDATE aulentis.export_jobs SET state='failed',error_code=$3 WHERE institution_id=$1 AND id=$2",
        [tenant, j.id, code],
      );
    }
    await c.query("COMMIT");
    return true;
  } catch (e) {
    try {
      await c.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw e;
  } finally {
    c.release(discard);
  }
}

export async function exportCatalog(c, a, selected) {
  requireStudioActor(a);
  if (selected !== null && !uuid(selected)) throw bad();
  const member = (
    await c.query(
      "SELECT revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND active",
      [a.institutionId, a.subject],
    )
  ).rows[0];
  if (!member) throw denied();
  const rows = (
    await c.query(
      `SELECT DISTINCT ON(v.entity_id) v.entity_id,v.snapshot->>'name' AS name,v.snapshot,g.read_fields
    FROM aulentis.studio_versions v LEFT JOIN aulentis.studio_grants g ON g.institution_id=v.institution_id AND g.entity_id=v.entity_id AND g.subject=$2
    WHERE v.institution_id=$1 AND v.state='published' AND NOT EXISTS(SELECT 1 FROM aulentis.studio_versions x WHERE x.institution_id=v.institution_id AND x.entity_id=v.entity_id AND x.state='retired')
      AND ($3::boolean OR (g.can_export AND g.role=$4 AND g.membership_revision=$5 AND cardinality(g.read_fields)>0))
    ORDER BY v.entity_id,v.revision DESC LIMIT 51`,
      [a.institutionId, a.subject, a.role === "admin", a.role, member.revision],
    )
  ).rows;
  const items = rows
    .slice(0, 50)
    .filter((r) =>
      studioFields(r.snapshot).some(
        (f) =>
          scalar.has(f.type) &&
          visibleFields(
            a.role === "admin" ? null : { read_fields: r.read_fields },
            r.snapshot,
          ).includes(f.key),
      ),
    )
    .map(({ entity_id, name }) => ({ entity_id, name }));
  if (selected && !items.some((i) => i.entity_id === selected)) {
    const p = await policy(c, a, selected);
    if (p.fields.length) {
      const v = (
        await c.query(
          "SELECT snapshot->>'name' AS name FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 AND revision=$3",
          [a.institutionId, selected, p.revision],
        )
      ).rows[0];
      items.unshift({ entity_id: selected, name: v.name });
    }
  }
  return items;
}
