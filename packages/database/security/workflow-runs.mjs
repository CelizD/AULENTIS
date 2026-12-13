import { randomUUID } from "node:crypto";
import { SecurityError, authorize, validTenant } from "./store.mjs";
import { validSubject } from "./memberships.mjs";
import {
  compileWorkflow,
  WorkflowValidationError,
} from "../../domain/workflow.mjs";
import { WorkflowSimulationError } from "../../domain/workflow-simulation.mjs";
import { planWorkflowRun } from "../../domain/workflow-execution.mjs";

const uuid = (v) => validTenant(v) && v === v.toLowerCase();
const bad = () => new SecurityError(400, "INVALID_FLOW_REQUEST");
const denied = () => new SecurityError(403, "ACCESS_DENIED");
const missing = () => new SecurityError(404, "NOT_FOUND");
const conflict = (code = "STALE_RUN") => new SecurityError(409, code);
const exact = (v, keys) =>
  v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(v).length === keys.length &&
  keys.every((k) => Object.hasOwn(v, k));
const revision = (v) => Number.isSafeInteger(v) && v >= 1 && v <= 31;
const one = async (c, sql, p) => (await c.query(sql, p)).rows[0];
const runColumns =
  "r.run_id,r.workflow_id,r.workflow_revision,r.trigger_id,r.trigger_revision,r.requester_subject,r.actor_subject,r.requester_revision,r.input,r.assignments,w.schema_revision";
const transitionColumns =
  "revision,state,node_id,task_id,error_code,created_at";
const flowRoles = new Set(["admin", "reviewer", "requester"]);
const scalar = new Set([
  "integer",
  "decimal",
  "money",
  "text",
  "boolean",
  "date",
  "enum",
]);
const catalog = (s) =>
  s.sections
    .flatMap((section) => section.fields)
    .filter((r) => !r.visibleWhen && scalar.has(r.field.type))
    .map(({ field: f }) => ({
      key: f.key,
      type: f.type,
      required: f.required,
      ...(f.type === "money" ? { currency: f.currency } : {}),
    }));
function access(a) {
  if (!a.mfa || !flowRoles.has(a.role)) throw denied();
}
async function membership(c, t, s) {
  return one(
    c,
    "SELECT subject,role,revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND active",
    [t, s],
  );
}
async function actor(c, a) {
  access(a);
  const m = await membership(c, a.institutionId, a.subject);
  if (!m || m.role !== a.role) throw denied();
  return m;
}
async function seed(c, t, id) {
  if (!uuid(id)) throw bad();
  return one(
    c,
    `SELECT ${runColumns} FROM aulentis.workflow_runs r JOIN aulentis.workflow_versions w ON w.institution_id=r.institution_id AND w.workflow_id=r.workflow_id AND w.revision=r.workflow_revision WHERE r.institution_id=$1 AND r.run_id=$2`,
    [t, id],
  );
}
async function current(c, t, id) {
  return one(
    c,
    `SELECT ${transitionColumns} FROM aulentis.workflow_run_transitions WHERE institution_id=$1 AND run_id=$2 ORDER BY revision DESC LIMIT 1`,
    [t, id],
  );
}
async function pinned(c, t, wid, tid, trev, requireCurrent) {
  const p = await one(
    c,
    `SELECT w.workflow_id,w.revision AS workflow_revision,w.schema_revision,w.snapshot,s.snapshot AS schema,tr.definition
    FROM aulentis.workflow_trigger_versions tr JOIN aulentis.workflow_versions w ON w.institution_id=tr.institution_id AND w.workflow_id=tr.workflow_id AND w.revision=tr.workflow_revision
    JOIN aulentis.studio_versions s ON s.institution_id=w.institution_id AND s.entity_id=w.entity_id AND s.revision=w.schema_revision
    WHERE tr.institution_id=$1 AND tr.workflow_id=$2 AND tr.trigger_id=$3 AND tr.revision=$4 AND w.state='published' AND s.state='published'
    AND (NOT $5::boolean OR aulentis.formula_schema_current(w.institution_id,w.entity_id,w.schema_revision))`,
    [t, wid, tid, trev, requireCurrent],
  );
  if (!p) throw missing();
  return { ...p, fields: catalog(p.schema) };
}
function plan(p, input, completed) {
  try {
    return planWorkflowRun(
      p.snapshot,
      p.fields,
      { trigger: p.definition, event: input.event, values: input.values },
      completed,
    );
  } catch (e) {
    if (
      e instanceof WorkflowSimulationError ||
      e instanceof WorkflowValidationError
    )
      throw new SecurityError(400, e.code);
    throw e;
  }
}
async function transition(
  c,
  t,
  r,
  p,
  next,
  rev,
  decision = null,
  actionJobId = null,
) {
  let taskId = null;
  if (next.status === "waiting_task") {
    const assignment = r.assignments[next.nodeId],
      m = assignment && (await membership(c, t, assignment.subject));
    if (!m || m.revision !== assignment.revision || m.role !== assignment.role)
      next = {
        status: "failed",
        nodeId: next.nodeId,
        error: "ASSIGNEE_UNAVAILABLE",
      };
    else {
      taskId = randomUUID();
      await c.query(
        "INSERT INTO aulentis.workflow_tasks(institution_id,task_id,run_id,node_id,kind,assigned_subject,assigned_role,assigned_revision) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          t,
          taskId,
          r.run_id,
          next.nodeId,
          next.kind,
          assignment.subject,
          assignment.role,
          assignment.revision,
        ],
      );
    }
  }
  if (next.status === "not_triggered") throw conflict("TRIGGER_NOT_MATCHED");
  const state = await one(
    c,
    `INSERT INTO aulentis.workflow_run_transitions(institution_id,run_id,revision,state,node_id,task_id,decision_id,error_code,action_job_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${transitionColumns}`,
    [
      t,
      r.run_id,
      rev,
      next.status,
      next.nodeId,
      taskId,
      decision,
      next.error ?? null,
      actionJobId,
    ],
  );
  return {
    runId: r.run_id,
    workflowId: r.workflow_id,
    workflowRevision: p.workflow_revision,
    schemaRevision: p.schema_revision,
    triggerId: r.trigger_id,
    triggerRevision: r.trigger_revision,
    ...state,
  };
}
const receipt = (r, state) => ({
  runId: r.run_id,
  workflowId: r.workflow_id,
  workflowRevision: r.workflow_revision,
  schemaRevision: r.schema_revision,
  triggerId: r.trigger_id,
  triggerRevision: r.trigger_revision,
  ...state,
});

export async function startWorkflowRun(c, a, binding, id, input) {
  authorize(a, "studio.manage", true);
  const m = await actor(c, a),
    t = a.institutionId;
  if (
    !uuid(id) ||
    !exact(input, [
      "workflowId",
      "triggerId",
      "triggerRevision",
      "requesterSubject",
      "assignments",
      "event",
      "values",
    ]) ||
    !uuid(input.workflowId) ||
    !uuid(input.triggerId) ||
    !revision(input.triggerRevision) ||
    input.triggerRevision > 30 ||
    !validSubject(input.requesterSubject) ||
    !input.assignments ||
    typeof input.assignments !== "object" ||
    Array.isArray(input.assignments) ||
    Object.keys(input.assignments).length > 30
  )
    throw bad();
  const previous = await seed(c, t, id);
  if (previous) {
    const same = await one(
      c,
      "SELECT input=$3::jsonb AS same FROM aulentis.workflow_runs WHERE institution_id=$1 AND run_id=$2",
      [t, id, JSON.stringify(input)],
    );
    if (previous.actor_subject !== a.subject || !same.same)
      throw conflict("RUN_ID_CONFLICT");
    return { ...receipt(previous, await current(c, t, id)), replayed: true };
  }
  const p = await pinned(
    c,
    t,
    input.workflowId,
    input.triggerId,
    input.triggerRevision,
    true,
  );
  const owner = await membership(c, t, input.requesterSubject);
  if (!owner || owner.role !== "requester") throw denied();
  let graph;
  try {
    graph = compileWorkflow(p.snapshot, p.fields);
  } catch (e) {
    if (e instanceof WorkflowValidationError)
      throw new SecurityError(400, e.code);
    throw e;
  }
  const nodes = graph.draft.nodes.filter((n) =>
    ["task", "approval"].includes(n.type),
  );
  if (
    Object.keys(input.assignments).length !== nodes.length ||
    !nodes.every(
      (n) =>
        Object.hasOwn(input.assignments, n.id) &&
        validSubject(input.assignments[n.id]),
    )
  )
    throw bad();
  const assignments = Object.create(null);
  for (const n of nodes) {
    const s = input.assignments[n.id],
      member = await membership(c, t, s);
    if (
      !member ||
      member.role !== n.config.role ||
      (member.role === "requester" && s !== owner.subject) ||
      (n.type === "approval" && [owner.subject, a.subject].includes(s))
    )
      throw denied();
    assignments[n.id] = {
      subject: s,
      role: member.role,
      revision: member.revision,
    };
  }
  const next = plan(p, input, []);
  if (next.status === "not_triggered") throw conflict("TRIGGER_NOT_MATCHED");
  // Malformed values/graphs and immediate condition errors create no run.
  if (next.status === "failed")
    throw new SecurityError(400, next.error || "INVALID_FLOW_REQUEST");
  if (
    (
      await one(
        c,
        "SELECT count(*)::int n FROM aulentis.workflow_runs WHERE institution_id=$1",
        [t],
      )
    ).n >= 500
  )
    throw conflict("RUN_LIMIT");
  const r = await one(
    c,
    `INSERT INTO aulentis.workflow_runs(institution_id,run_id,workflow_id,workflow_revision,trigger_id,trigger_revision,requester_subject,requester_revision,input,assignments,actor_subject,session_hash,membership_revision)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING run_id,workflow_id,workflow_revision,trigger_id,trigger_revision,assignments`,
    [
      t,
      id,
      p.workflow_id,
      p.workflow_revision,
      input.triggerId,
      input.triggerRevision,
      owner.subject,
      owner.revision,
      input,
      assignments,
      a.subject,
      binding,
      m.revision,
    ],
  );
  const state = await transition(c, t, r, p, next, 1);
  await c.query(
    "INSERT INTO aulentis.security_events(institution_id,actor_subject,action) VALUES($1,$2,'workflow.run_started')",
    [t, a.subject],
  );
  return { ...state, replayed: false };
}
export async function decideWorkflowTask(c, a, binding, id, input) {
  const m = await actor(c, a),
    t = a.institutionId;
  if (
    !uuid(id) ||
    !exact(input, ["decisionId", "expectedRevision", "outcome"]) ||
    !uuid(input.decisionId) ||
    !revision(input.expectedRevision) ||
    !["approve", "reject", "complete"].includes(input.outcome)
  )
    throw bad();
  const task = await one(
    c,
    "SELECT * FROM aulentis.workflow_tasks WHERE institution_id=$1 AND task_id=$2",
    [t, id],
  );
  if (!task) throw missing();
  const r = await seed(c, t, task.run_id);
  if (
    !(
      await one(
        c,
        "SELECT aulentis.workflow_task_actor($1,$2,$3,$4,$5) AS allowed",
        [t, id, a.subject, a.role, m.revision],
      )
    ).allowed ||
    (task.kind === "approval" &&
      [r.actor_subject, r.requester_subject].includes(a.subject))
  )
    throw denied();
  if (
    (task.kind === "approval" && input.outcome === "complete") ||
    (task.kind === "task" && input.outcome !== "complete")
  )
    throw bad();
  const before = await current(c, t, r.run_id);
  const prior = await one(
    c,
    "SELECT decision_id,task_id,outcome,expected_revision,actor_subject FROM aulentis.workflow_decisions WHERE institution_id=$1 AND decision_id=$2",
    [t, input.decisionId],
  );
  if (prior) {
    if (
      prior.task_id !== id ||
      prior.outcome !== input.outcome ||
      prior.expected_revision !== input.expectedRevision ||
      prior.actor_subject !== a.subject
    )
      throw conflict("DECISION_ID_CONFLICT");
    return { ...receipt(r, before), replayed: true };
  }
  if (
    before.state !== "waiting_task" ||
    before.task_id !== id ||
    before.revision !== input.expectedRevision
  )
    throw conflict();
  const p = await pinned(
    c,
    t,
    r.workflow_id,
    r.trigger_id,
    r.trigger_revision,
    false,
  );
  if (p.workflow_revision !== r.workflow_revision)
    throw conflict("WORKFLOW_PIN");
  try {
    await c.query(
      "INSERT INTO aulentis.workflow_decisions(institution_id,decision_id,run_id,task_id,expected_revision,outcome,actor_subject,session_hash,membership_revision) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        t,
        input.decisionId,
        r.run_id,
        id,
        before.revision,
        input.outcome,
        a.subject,
        binding,
        m.revision,
      ],
    );
  } catch (e) {
    if (e?.code === "23514") throw denied();
    throw e;
  }
  const completed = await completedSteps(c, t, r.run_id);
  const next = plan(p, r.input, completed);
  const state = await transition(
    c,
    t,
    r,
    p,
    next,
    before.revision + 1,
    input.decisionId,
  );
  await c.query(
    "INSERT INTO aulentis.security_events(institution_id,actor_subject,action) VALUES($1,$2,'workflow.task_decided')",
    [t, a.subject],
  );
  return { ...state, replayed: false };
}
async function completedSteps(c, t, id) {
  return (
    await c.query(
      `SELECT x.node_id AS "nodeId",x.kind,d.outcome,d.expected_revision AS rev FROM aulentis.workflow_decisions d JOIN aulentis.workflow_tasks x USING(institution_id,run_id,task_id) WHERE d.institution_id=$1 AND d.run_id=$2
  UNION ALL SELECT j.node_id,'action','delivered',j.run_revision FROM aulentis.workflow_action_jobs j JOIN aulentis.workflow_action_effects e USING(institution_id,run_id,job_id) WHERE j.institution_id=$1 AND j.run_id=$2 AND j.state='delivered' ORDER BY rev`,
      [t, id],
    )
  ).rows;
}
// Internal only: called inside the worker/cancellation transaction after the durable terminal job update.
export async function advanceWorkflowAction(c, t, job) {
  const r = await seed(c, t, job.run_id),
    before = await current(c, t, job.run_id);
  if (
    !r ||
    before.state !== "waiting_action" ||
    before.revision !== job.run_revision ||
    before.node_id !== job.node_id
  )
    throw conflict();
  const p = await pinned(
    c,
    t,
    r.workflow_id,
    r.trigger_id,
    r.trigger_revision,
    false,
  );
  if (p.workflow_revision !== r.workflow_revision)
    throw conflict("WORKFLOW_PIN");
  const next =
    job.state === "delivered"
      ? plan(p, r.input, await completedSteps(c, t, r.run_id))
      : job.state === "cancelled"
        ? { status: "cancelled", nodeId: job.node_id, error: null }
        : { status: "failed", nodeId: job.node_id, error: job.error_code };
  return transition(c, t, r, p, next, before.revision + 1, null, job.job_id);
}
export async function workflowRunDetail(c, a, id) {
  await actor(c, a);
  const t = a.institutionId,
    r = await seed(c, t, id);
  if (!r || (a.role !== "admin" && r.requester_subject !== a.subject))
    throw missing();
  const history = (
    await c.query(
      `SELECT ${transitionColumns}${a.role === "admin" ? ",decision_id,action_job_id,deadline_task_id" : ""} FROM aulentis.workflow_run_transitions WHERE institution_id=$1 AND run_id=$2 ORDER BY revision`,
      [t, id],
    )
  ).rows;
  const decisions = (
    await c.query(
      `SELECT t.node_id,d.outcome,d.expected_revision,d.created_at${a.role === "admin" ? ",d.actor_subject" : ""} FROM aulentis.workflow_decisions d JOIN aulentis.workflow_tasks t USING(institution_id,run_id,task_id) WHERE d.institution_id=$1 AND d.run_id=$2 ORDER BY expected_revision`,
      [t, id],
    )
  ).rows;
  return {
    ...receipt(r, history.at(-1)),
    ...(a.role === "admin" ? { initiatorSubject: r.actor_subject } : {}),
    history,
    decisions,
  };
}
export async function workflowRunList(c, a) {
  await actor(c, a);
  const t = a.institutionId;
  return {
    items: (
      await c.query(
        `SELECT r.run_id,r.workflow_id,r.workflow_revision,r.trigger_id,r.trigger_revision,v.revision,v.state,v.node_id,v.created_at
   FROM aulentis.workflow_runs r CROSS JOIN LATERAL (SELECT revision,state,node_id,created_at FROM aulentis.workflow_run_transitions WHERE institution_id=r.institution_id AND run_id=r.run_id ORDER BY revision DESC LIMIT 1) v
   WHERE r.institution_id=$1 AND ($2::boolean OR r.requester_subject=$3) ORDER BY r.created_at DESC LIMIT 100`,
        [t, a.role === "admin", a.subject],
      )
    ).rows,
  };
}
export async function workflowTaskInbox(c, a) {
  const m = await actor(c, a);
  return {
    items: (
      await c.query(
        `SELECT t.task_id,t.run_id,t.node_id,t.kind,v.revision,t.created_at,l.due_at,coalesce(e.outcome='escalated',false) AS escalated FROM aulentis.workflow_tasks t
   JOIN aulentis.workflow_run_transitions v USING(institution_id,run_id,task_id)
   LEFT JOIN aulentis.workflow_task_deadlines l USING(institution_id,task_id)
   LEFT JOIN aulentis.workflow_task_expirations e USING(institution_id,task_id)
   WHERE t.institution_id=$1 AND aulentis.workflow_task_actor($1,t.task_id,$2,$3,$4)
   AND NOT EXISTS(SELECT 1 FROM aulentis.workflow_decisions d WHERE d.institution_id=t.institution_id AND d.task_id=t.task_id)
   AND v.revision=(SELECT max(revision) FROM aulentis.workflow_run_transitions x WHERE x.institution_id=t.institution_id AND x.run_id=t.run_id)
   ORDER BY t.created_at DESC LIMIT 100`,
        [a.institutionId, a.subject, a.role, m.revision],
      )
    ).rows,
  };
}
