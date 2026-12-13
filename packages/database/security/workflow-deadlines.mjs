import { authorize, SecurityError, validTenant } from "./store.mjs";
import { validSubject } from "./memberships.mjs";
const one = async (c, sql, values) => (await c.query(sql, values)).rows[0];
const valid = (v) => validTenant(v) && v === v.toLowerCase();
const int = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
const exact = (v, keys) =>
  v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(v).length === keys.length &&
  keys.every((k) => Object.hasOwn(v, k));
const bad = () => new SecurityError(400, "INVALID_FLOW_REQUEST");
const denied = () => new SecurityError(403, "ACCESS_DENIED");
const stale = () => new SecurityError(409, "STALE_RUN");
const missing = () => new SecurityError(404, "NOT_FOUND");
async function admin(c, a) {
  authorize(a, "studio.manage", true);
  const m = await one(
    c,
    "SELECT revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND role='admin' AND active",
    [a.institutionId, a.subject],
  );
  if (!m) throw denied();
  return m.revision;
}
export async function registerWorkflowSla(c, a, binding, input) {
  const memberRevision = await admin(c, a),
    t = a.institutionId;
  if (
    !exact(input, [
      "workflowId",
      "workflowRevision",
      "nodeId",
      "expectedRevision",
      "calendar",
      "slaSeconds",
      "escalationSubject",
    ]) ||
    !valid(input.workflowId) ||
    !int(input.workflowRevision, 1, 30) ||
    typeof input.nodeId !== "string" ||
    !/^[a-z][a-z0-9_]{0,63}$/.test(input.nodeId) ||
    !int(input.expectedRevision, 0, 29) ||
    !["continuous", "weekdays_utc"].includes(input.calendar) ||
    !int(input.slaSeconds, 1, 604800) ||
    (input.escalationSubject !== null && !validSubject(input.escalationSubject))
  )
    throw bad();
  const p = [t, input.workflowId, input.workflowRevision, input.nodeId];
  const node = await one(
    c,
    "SELECT n->'config'->>'role' AS role FROM aulentis.workflow_versions w CROSS JOIN LATERAL jsonb_array_elements(w.snapshot->'nodes') n WHERE w.institution_id=$1 AND w.workflow_id=$2 AND w.revision=$3 AND w.state='published' AND n->>'id'=$4 AND n->>'type' IN ('task','approval')",
    p,
  );
  if (!node) throw missing();
  const prev = await one(
    c,
    "SELECT coalesce(max(revision),0)::int AS revision FROM aulentis.workflow_sla_policies WHERE institution_id=$1 AND workflow_id=$2 AND workflow_revision=$3 AND node_id=$4",
    p,
  );
  if (prev.revision !== input.expectedRevision) throw stale();
  let escalationRevision = null;
  if (input.escalationSubject !== null) {
    const m = await one(
      c,
      "SELECT revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND role=$3 AND active",
      [t, input.escalationSubject, node.role],
    );
    if (!m || node.role === "requester") throw denied();
    escalationRevision = m.revision;
  }
  return one(
    c,
    "INSERT INTO aulentis.workflow_sla_policies(institution_id,workflow_id,workflow_revision,node_id,revision,calendar,sla_seconds,escalation_subject,escalation_revision,actor_subject,session_hash,membership_revision) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING workflow_id,workflow_revision,node_id,revision,calendar,sla_seconds,escalation_subject,created_at",
    [
      ...p,
      prev.revision + 1,
      input.calendar,
      input.slaSeconds,
      input.escalationSubject,
      escalationRevision,
      a.subject,
      binding,
      memberRevision,
    ],
  );
}
export async function delegateWorkflowTask(c, a, binding, id, input) {
  const memberRevision = await admin(c, a),
    t = a.institutionId;
  if (
    !valid(id) ||
    !exact(input, [
      "delegationId",
      "expectedRevision",
      "delegateSubject",
      "durationSeconds",
    ]) ||
    !valid(input.delegationId) ||
    !int(input.expectedRevision, 1, 30) ||
    !validSubject(input.delegateSubject) ||
    !int(input.durationSeconds, 1, 604800)
  )
    throw bad();
  const task = await one(
    c,
    "SELECT t.task_id,t.run_id,t.kind,t.assigned_subject,t.assigned_role,t.assigned_revision,r.actor_subject,r.requester_subject,v.state,v.revision,v.task_id AS current_task FROM aulentis.workflow_tasks t JOIN aulentis.workflow_runs r USING(institution_id,run_id) CROSS JOIN LATERAL (SELECT state,revision,task_id FROM aulentis.workflow_run_transitions WHERE institution_id=t.institution_id AND run_id=t.run_id ORDER BY revision DESC LIMIT 1) v WHERE t.institution_id=$1 AND t.task_id=$2",
    [t, id],
  );
  if (!task) throw missing();
  const prior = await one(
    c,
    "SELECT delegation_id,task_id,delegate_subject,duration_seconds,expected_revision,actor_subject,starts_at,ends_at FROM aulentis.workflow_task_delegations WHERE institution_id=$1 AND delegation_id=$2",
    [t, input.delegationId],
  );
  if (prior) {
    if (
      prior.task_id !== id ||
      prior.delegate_subject !== input.delegateSubject ||
      prior.duration_seconds !== input.durationSeconds ||
      prior.expected_revision !== input.expectedRevision ||
      prior.actor_subject !== a.subject
    )
      throw stale();
    return {
      delegation_id: prior.delegation_id,
      task_id: id,
      delegate_subject: prior.delegate_subject,
      starts_at: prior.starts_at,
      ends_at: prior.ends_at,
      replayed: true,
    };
  }
  if (
    task.state !== "waiting_task" ||
    task.current_task !== id ||
    task.revision !== input.expectedRevision
  )
    throw stale();
  if (
    task.assigned_role === "requester" ||
    task.assigned_subject === input.delegateSubject ||
    (task.kind === "approval" &&
      [task.actor_subject, task.requester_subject].includes(
        input.delegateSubject,
      ))
  )
    throw denied();
  const m = await one(
    c,
    "SELECT revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND role=$3 AND active",
    [t, input.delegateSubject, task.assigned_role],
  );
  const original = await one(
    c,
    "SELECT revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND role=$3 AND revision=$4 AND active",
    [t, task.assigned_subject, task.assigned_role, task.assigned_revision],
  );
  if (!m || !original) throw denied();
  const block = await one(
    c,
    "SELECT EXISTS(SELECT 1 FROM aulentis.workflow_task_expirations WHERE institution_id=$1 AND task_id=$2) OR EXISTS(SELECT 1 FROM aulentis.workflow_task_deadlines WHERE institution_id=$1 AND task_id=$2 AND due_at<clock_timestamp()+$3::integer*interval '1 second') OR EXISTS(SELECT 1 FROM aulentis.workflow_task_delegations d WHERE d.institution_id=$1 AND d.task_id=$2 AND d.ends_at>clock_timestamp() AND NOT EXISTS(SELECT 1 FROM aulentis.workflow_delegation_revocations x WHERE x.institution_id=d.institution_id AND x.delegation_id=d.delegation_id)) AS blocked",
    [t, id, input.durationSeconds],
  );
  if (block.blocked) throw stale();
  let row;
  try {
    row = await one(
      c,
      "INSERT INTO aulentis.workflow_task_delegations(institution_id,delegation_id,task_id,run_id,expected_revision,delegate_subject,delegate_revision,duration_seconds,actor_subject,session_hash,membership_revision) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING delegation_id,task_id,delegate_subject,starts_at,ends_at",
      [
        t,
        input.delegationId,
        id,
        task.run_id,
        input.expectedRevision,
        input.delegateSubject,
        m.revision,
        input.durationSeconds,
        a.subject,
        binding,
        memberRevision,
      ],
    );
  } catch (e) {
    if (e?.code === "23514") throw stale();
    throw e;
  }
  return { ...row, replayed: false };
}
export async function revokeWorkflowDelegation(c, a, binding, id, input) {
  const memberRevision = await admin(c, a),
    t = a.institutionId;
  if (!valid(id) || !exact(input, [])) throw bad();
  if (
    !(await one(
      c,
      "SELECT delegation_id FROM aulentis.workflow_task_delegations WHERE institution_id=$1 AND delegation_id=$2",
      [t, id],
    ))
  )
    throw missing();
  if (
    await one(
      c,
      "SELECT delegation_id FROM aulentis.workflow_delegation_revocations WHERE institution_id=$1 AND delegation_id=$2",
      [t, id],
    )
  )
    return { delegation_id: id, replayed: true };
  await c.query(
    "INSERT INTO aulentis.workflow_delegation_revocations(institution_id,delegation_id,actor_subject,session_hash,membership_revision) VALUES($1,$2,$3,$4,$5)",
    [t, id, a.subject, binding, memberRevision],
  );
  return { delegation_id: id, replayed: false };
}
export async function workflowDeadlineDashboard(c, a) {
  await admin(c, a);
  const t = a.institutionId;
  return {
    policies: (
      await c.query(
        "SELECT workflow_id,workflow_revision,node_id,revision,calendar,sla_seconds,escalation_subject,created_at FROM aulentis.workflow_sla_policies WHERE institution_id=$1 ORDER BY created_at DESC LIMIT 100",
        [t],
      )
    ).rows,
    tasks: (
      await c.query(
        "SELECT t.task_id,t.run_id,t.node_id,t.kind,t.assigned_subject,t.assigned_role,v.revision,l.due_at,l.policy_revision,e.outcome,e.escalation_subject FROM aulentis.workflow_tasks t JOIN aulentis.workflow_run_transitions v USING(institution_id,run_id,task_id) LEFT JOIN aulentis.workflow_task_deadlines l USING(institution_id,task_id) LEFT JOIN aulentis.workflow_task_expirations e USING(institution_id,task_id) WHERE t.institution_id=$1 AND (v.revision=(SELECT max(revision) FROM aulentis.workflow_run_transitions x WHERE x.institution_id=t.institution_id AND x.run_id=t.run_id) OR e.outcome IS NOT NULL) ORDER BY t.created_at DESC LIMIT 100",
        [t],
      )
    ).rows,
    delegations: (
      await c.query(
        "SELECT d.delegation_id,d.task_id,d.delegate_subject,d.starts_at,d.ends_at,d.actor_subject,x.created_at AS revoked_at FROM aulentis.workflow_task_delegations d LEFT JOIN aulentis.workflow_delegation_revocations x USING(institution_id,delegation_id) WHERE d.institution_id=$1 ORDER BY d.starts_at DESC LIMIT 100",
        [t],
      )
    ).rows,
  };
}
export async function processWorkflowDeadline(pool, tenant) {
  if (!valid(tenant)) throw bad();
  const c = await pool.connect();
  let discard = false;
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('app.institution_id',$1,true)", [tenant]);
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,80402))", [
      tenant,
    ]);
    const row = await one(
      c,
      "SELECT d.task_id,d.run_id,v.revision FROM aulentis.workflow_task_deadlines d JOIN aulentis.workflow_run_transitions v USING(institution_id,run_id,task_id) JOIN aulentis.institutions i ON i.id=d.institution_id WHERE d.institution_id=$1 AND i.active AND d.due_at<=clock_timestamp() AND v.revision=(SELECT max(revision) FROM aulentis.workflow_run_transitions x WHERE x.institution_id=d.institution_id AND x.run_id=d.run_id) AND NOT EXISTS(SELECT 1 FROM aulentis.workflow_task_expirations e WHERE e.institution_id=d.institution_id AND e.task_id=d.task_id) ORDER BY d.due_at,d.task_id LIMIT 1",
      [tenant],
    );
    if (row)
      await c.query(
        "INSERT INTO aulentis.workflow_task_expirations(institution_id,task_id,run_id,expected_revision) VALUES($1,$2,$3,$4)",
        [tenant, row.task_id, row.run_id, row.revision],
      );
    await c.query("COMMIT");
    return !!row;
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
