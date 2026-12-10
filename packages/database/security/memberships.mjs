import { authorize, SecurityError, validTenant } from "./store.mjs";

const roles = ["admin", "designer", "reviewer", "requester", "auditor"];
const actions = ["role", "suspend", "reactivate", "grant", "revoke"];
const bad = () => new SecurityError(400, "INVALID_INPUT");
const missing = () => new SecurityError(404, "NOT_FOUND");
const conflict = () => new SecurityError(409, "MEMBERSHIP_CONFLICT");
export const validSubject = (value) =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= 200 &&
  value.trim() === value &&
  !/[\u0000-\u001f\u007f]/.test(value);

export async function membershipDetails(c, a) {
  authorize(a, "membership.manage", true);
  const members = (
    await c.query(
      "SELECT subject,role,active,revision FROM aulentis.memberships WHERE institution_id=$1 ORDER BY subject LIMIT 1001",
      [a.institutionId],
    )
  ).rows;
  const grants = (
    await c.query(
      "SELECT subject,campus_id,department_id FROM aulentis.scope_grants WHERE institution_id=$1 ORDER BY subject,campus_id,department_id LIMIT 5001",
      [a.institutionId],
    )
  ).rows;
  if (members.length > 1000 || grants.length > 5000)
    throw new SecurityError(409, "MEMBERSHIP_LIMIT");
  return members.map((m) => ({
    ...m,
    scopes: grants
      .filter((g) => g.subject === m.subject)
      .map(({ campus_id, department_id }) => ({ campus_id, department_id })),
  }));
}

export async function manageMembership(c, a, input, { legacy = false } = {}) {
  authorize(a, "membership.manage", true);
  if (!input || !validSubject(input.subject) || !actions.includes(input.action))
    throw bad();
  const { subject, action } = input,
    tenant = a.institutionId;
  const fields = [
    "subject",
    "action",
    "revision",
    ...(action === "role"
      ? ["role"]
      : ["grant", "revoke"].includes(action)
        ? ["campus_id", "department_id"]
        : []),
  ];
  if (
    Object.keys(input).some((k) => !fields.includes(k)) ||
    (!legacy &&
      (!Number.isSafeInteger(input.revision) ||
        input.revision < 1 ||
        input.revision >= 2147483647))
  )
    throw bad();
  if (subject === a.subject) throw new SecurityError(403, "ACCESS_DENIED");
  const member = (
    await c.query(
      "SELECT role,active,revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 FOR UPDATE",
      [tenant, subject],
    )
  ).rows[0];
  if (!member) throw missing();
  if (!legacy && member.revision !== input.revision) throw conflict();
  // Operator-created initial admin cannot be activated without consuming its MFA invitation.
  const pending = (
    await c.query(
      "SELECT 1 FROM aulentis.initial_admin_invitations WHERE institution_id=$1 AND subject=$2 AND used_at IS NULL",
      [tenant, subject],
    )
  ).rowCount;
  if (pending) throw conflict();
  let role = member.role,
    active = member.active,
    campus = null,
    department = null;
  if (action === "role") {
    if (!roles.includes(input.role)) throw bad();
    if (!active || role === input.role) throw conflict();
    role = input.role;
  } else if (action === "suspend") {
    if (!active) return { ok: true, revision: member.revision };
    active = false;
  } else if (action === "reactivate") {
    if (active) throw conflict();
    active = true;
  } else {
    if (!active || role === "admin") throw conflict();
    if (
      !validTenant(input.campus_id) ||
      (input.department_id != null && !validTenant(input.department_id))
    )
      throw bad();
    campus = input.campus_id.toLowerCase();
    department = input.department_id?.toLowerCase() ?? null;
    if (action === "grant") {
      if (
        !(
          await c.query(
            "SELECT 1 FROM aulentis.campuses WHERE institution_id=$1 AND id=$2 AND active",
            [tenant, campus],
          )
        ).rowCount
      )
        throw missing();
      if (
        department &&
        !(
          await c.query(
            "SELECT 1 FROM aulentis.departments WHERE institution_id=$1 AND campus_id=$2 AND id=$3 AND active",
            [tenant, campus, department],
          )
        ).rowCount
      )
        throw missing();
      const result = await c.query(
        "INSERT INTO aulentis.scope_grants(institution_id,subject,campus_id,department_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
        [tenant, subject, campus, department],
      );
      if (!result.rowCount) throw conflict();
    } else {
      const result = await c.query(
        "DELETE FROM aulentis.scope_grants WHERE institution_id=$1 AND subject=$2 AND campus_id=$3 AND department_id IS NOT DISTINCT FROM $4::uuid",
        [tenant, subject, campus, department],
      );
      if (!result.rowCount) throw missing();
    }
  }
  if (
    member.active &&
    member.role === "admin" &&
    (!active || role !== "admin")
  ) {
    if (
      !(
        await c.query(
          "SELECT 1 FROM aulentis.memberships WHERE institution_id=$1 AND subject<>$2 AND active AND role='admin' LIMIT 1",
          [tenant, subject],
        )
      ).rowCount
    )
      throw conflict();
  }
  const next = (
    await c.query(
      "UPDATE aulentis.memberships SET role=$3,active=$4,revision=revision+1 WHERE institution_id=$1 AND subject=$2 RETURNING revision",
      [tenant, subject, role, active],
    )
  ).rows[0];
  const event = async (kind, campusId, departmentId) =>
    c.query(
      "INSERT INTO aulentis.membership_events(institution_id,actor_subject,target_subject,action,revision,role,campus_id,department_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        tenant,
        a.subject,
        subject,
        kind,
        next.revision,
        role,
        campusId,
        departmentId,
      ],
    );
  // Never restore old grants implicitly after a role or state change.
  if (action === "role" || action === "suspend" || action === "reactivate") {
    const removed = (
      await c.query(
        "DELETE FROM aulentis.scope_grants WHERE institution_id=$1 AND subject=$2 RETURNING campus_id,department_id",
        [tenant, subject],
      )
    ).rows;
    for (const g of removed)
      await event("revoke", g.campus_id, g.department_id);
  }
  await event(action, campus, department);
  await c.query(
    "UPDATE aulentis.sessions SET revoked_at=now() WHERE institution_id=$1 AND subject=$2 AND revoked_at IS NULL",
    [tenant, subject],
  );
  const notice = {
    role: "membership.role_changed",
    suspend: "membership.suspended",
    reactivate: "membership.reactivated",
    grant: "membership.scope_changed",
    revoke: "membership.scope_changed",
  }[action];
  await c.query(
    "INSERT INTO aulentis.security_notices(institution_id,subject,action) VALUES($1,$2,$3)",
    [tenant, subject, notice],
  );
  if (action === "suspend")
    await c.query(
      "INSERT INTO aulentis.security_events(institution_id,actor_subject,action) VALUES($1,$2,'membership.suspended')",
      [tenant, a.subject],
    );
  return { ok: true, revision: next.revision };
}
