import { authorize, SecurityError, validTenant } from "./store.mjs";
import { validateStudioDraft } from "../../domain/studio-editor.mjs";
import { diffStudioVersions } from "../../domain/studio-versions.mjs";
const invalid = () => new SecurityError(400, "INVALID_STUDIO_REQUEST");
const conflict = (code = "STUDIO_CONFLICT") => new SecurityError(409, code);
const columns = "entity_id,revision,state,snapshot,created_at";
async function latest(c, a, id, state) {
  return (
    await c.query(
      `SELECT ${columns} FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 AND ($3::text IS NULL OR state=$3) ORDER BY revision DESC LIMIT 1`,
      [a.institutionId, id, state ?? null],
    )
  ).rows[0];
}
export async function studioRead(c, a, id, revision) {
  authorize(a, "studio.manage", true);
  if (
    !validTenant(id) ||
    (revision !== null &&
      (!/^[1-9][0-9]{0,3}$/.test(revision) || Number(revision) > 1000))
  )
    throw invalid();
  if (revision !== null) {
    const row = (
      await c.query(
        `SELECT ${columns} FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 AND revision=$3`,
        [a.institutionId, id, Number(revision)],
      )
    ).rows[0];
    if (!row) throw new SecurityError(404, "NOT_FOUND");
    return row;
  }
  const current = await latest(c, a, id);
  if (!current) throw new SecurityError(404, "NOT_FOUND");
  const published = await latest(c, a, id, "published");
  return {
    current,
    published: published ?? null,
    activePublished:
      current.state !== "retired" ? (published?.revision ?? null) : null,
    diff:
      published && current.state === "draft"
        ? diffStudioVersions(published.snapshot, current.snapshot)
        : null,
  };
}
export async function studioWrite(c, a, id, action, input) {
  authorize(a, "studio.manage", true);
  if (
    !validTenant(id) ||
    !input ||
    Object.keys(input).some(
      (k) =>
        ![
          "expectedRevision",
          ...(action === "draft" ? ["draft"] : []),
        ].includes(k),
    ) ||
    !Number.isInteger(input.expectedRevision) ||
    input.expectedRevision < 0 ||
    input.expectedRevision >= 1000
  )
    throw invalid();
  id = id.toLowerCase();
  const current = await latest(c, a, id);
  if (
    (current?.revision ?? 0) !== input.expectedRevision ||
    current?.state === "retired"
  )
    throw conflict();
  let snapshot;
  if (action === "draft") {
    // Only already-published visible entities in the authenticated institution resolve.
    const entities = (
      await c.query(
        "SELECT DISTINCT entity_id FROM aulentis.studio_versions WHERE institution_id=$1 AND state='published' AND NOT EXISTS (SELECT 1 FROM aulentis.studio_versions r WHERE r.institution_id=$1 AND r.entity_id=studio_versions.entity_id AND r.state='retired')",
        [a.institutionId],
      )
    ).rows;
    const ids = new Set(entities.map((r) => r.entity_id));
    try {
      snapshot = validateStudioDraft(input.draft, {
        tenantId: a.institutionId,
        resolveEntity: (entityId) =>
          ids.has(entityId)
            ? { entityId, tenantId: a.institutionId }
            : undefined,
      });
    } catch {
      throw invalid();
    }
    if (snapshot.entityId !== id) throw invalid();
  } else if (action === "published" && current?.state === "draft") {
    snapshot = current.snapshot;
    const previous = await latest(c, a, id, "published");
    if (previous && !diffStudioVersions(previous.snapshot, snapshot).compatible)
      throw conflict("MIGRATION_REQUIRED");
    // Revalidate relation targets at publication time as well.
    const targets = (
      await c.query(
        "SELECT DISTINCT entity_id FROM aulentis.studio_versions WHERE institution_id=$1 AND state='published' AND NOT EXISTS (SELECT 1 FROM aulentis.studio_versions r WHERE r.institution_id=$1 AND r.entity_id=studio_versions.entity_id AND r.state='retired')",
        [a.institutionId],
      )
    ).rows;
    const ids = new Set(targets.map((r) => r.entity_id));
    try {
      snapshot = validateStudioDraft(snapshot, {
        tenantId: a.institutionId,
        resolveEntity: (entityId) =>
          ids.has(entityId)
            ? { entityId, tenantId: a.institutionId }
            : undefined,
      });
    } catch {
      throw invalid();
    }
  } else if (action === "retired" && current?.state === "published")
    snapshot = current.snapshot;
  else throw conflict();
  return (
    await c.query(
      `INSERT INTO aulentis.studio_versions(institution_id,entity_id,revision,state,snapshot,actor_subject) VALUES($1,$2,$3,$4,$5,$6) RETURNING ${columns}`,
      [
        a.institutionId,
        id,
        input.expectedRevision + 1,
        action,
        JSON.stringify(snapshot),
        a.subject,
      ],
    )
  ).rows[0];
}
