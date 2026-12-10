import { SecurityError, validTenant } from "./store.mjs";

export async function readContext(c, actor, tokenHash, requested) {
  const tenant = actor.institutionId;
  const institution = (
    await c.query(
      "SELECT id,name FROM aulentis.institutions WHERE id=$1 AND active",
      [tenant],
    )
  ).rows[0];
  const campuses = (
    await c.query(
      "SELECT c.id,c.name FROM aulentis.campuses c WHERE c.institution_id=$1 AND c.active AND ($2='admin' OR EXISTS(SELECT 1 FROM aulentis.scope_grants g WHERE g.institution_id=c.institution_id AND g.campus_id=c.id AND g.subject=$3 AND (g.department_id IS NULL OR EXISTS(SELECT 1 FROM aulentis.departments d WHERE d.institution_id=g.institution_id AND d.campus_id=g.campus_id AND d.id=g.department_id AND d.active)))) ORDER BY c.name,c.id LIMIT 1001",
      [tenant, actor.role, actor.subject],
    )
  ).rows;
  if (campuses.length > 1000) throw new SecurityError(409, "CONTEXT_LIMIT");
  const previous = (
    await c.query(
      "SELECT campus_id FROM aulentis.sessions WHERE institution_id=$1 AND token_hash=$2",
      [tenant, tokenHash],
    )
  ).rows[0].campus_id;
  let selected = previous;
  if (requested !== undefined) {
    if (requested !== null && !validTenant(requested))
      throw new SecurityError(400, "INVALID_CONTEXT");
    selected = requested?.toLowerCase() ?? null;
    if (selected && !campuses.some((campus) => campus.id === selected))
      throw new SecurityError(404, "NOT_FOUND");
  } else if (selected && !campuses.some((campus) => campus.id === selected)) {
    selected = null;
  }
  if (selected !== previous) {
    await c.query(
      "UPDATE aulentis.sessions SET campus_id=$3 WHERE institution_id=$1 AND token_hash=$2",
      [tenant, tokenHash, selected],
    );
    await c.query(
      "INSERT INTO aulentis.security_events(institution_id,actor_subject,action) VALUES($1,$2,'context.campus_changed')",
      [tenant, actor.subject],
    );
  }
  return {
    institution,
    campuses,
    campus_id: selected,
    role: actor.role,
    mfa: actor.mfa,
  };
}
