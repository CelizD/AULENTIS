import {
  TRIGGER_CATALOG,
  normalizeTrigger,
  simulateWorkflow,
  WorkflowSimulationError,
} from "../../domain/workflow-simulation.mjs";
import { SecurityError, authorize, validTenant } from "./store.mjs";
import {
  normalizeWorkflowDraft,
  compileWorkflow,
  WorkflowValidationError,
} from "../../domain/workflow.mjs";

const uuid = (v) => validTenant(v) && v === v.toLowerCase();
const invalid = () => new SecurityError(400, "INVALID_WORKFLOW");
const missing = () => new SecurityError(404, "NOT_FOUND");
const stale = () => new SecurityError(409, "STALE_WORKFLOW");
const limit = () => new SecurityError(409, "WORKFLOW_LIMIT");
const exact = (v, keys) =>
  v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(v).length === keys.length &&
  keys.every((k) => Object.hasOwn(v, k));
const revision = (v) => Number.isSafeInteger(v) && v >= 0 && v <= 100;
const columns =
  "workflow_id,revision,entity_id,schema_revision,state,snapshot,created_at";
const scalars = new Set([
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
    .flatMap((s) => s.fields)
    .filter((r) => !r.visibleWhen && scalars.has(r.field.type))
    .map(({ field: f }) => ({
      key: f.key,
      type: f.type,
      required: f.required,
      ...(f.type === "money" ? { currency: f.currency } : {}),
    }));
async function one(c, sql, params) {
  return (await c.query(sql, params)).rows[0];
}
async function member(c, a) {
  authorize(a, "studio.manage", true);
  const row = await one(
    c,
    "SELECT revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND role='admin' AND active",
    [a.institutionId, a.subject],
  );
  if (!row) throw new SecurityError(403, "ACCESS_DENIED");
  return row.revision;
}
async function schema(c, t, e) {
  if (!uuid(e)) throw invalid();
  return one(
    c,
    `SELECT revision,snapshot FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 AND state='published'
    AND (SELECT state FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 ORDER BY revision DESC LIMIT 1)<>'retired'
    ORDER BY revision DESC LIMIT 1`,
    [t, e],
  );
}
async function latest(c, t, id) {
  if (!uuid(id)) throw invalid();
  return one(
    c,
    `SELECT ${columns} FROM aulentis.workflow_versions WHERE institution_id=$1 AND workflow_id=$2 ORDER BY revision DESC LIMIT 1`,
    [t, id],
  );
}
async function caps(c, t, prev) {
  const r = await one(
    c,
    "SELECT count(*)::int AS versions,count(DISTINCT workflow_id)::int AS workflows FROM aulentis.workflow_versions WHERE institution_id=$1",
    [t],
  );
  if (
    r.versions >= 1000 ||
    (!prev && r.workflows >= 50) ||
    prev?.revision >= 100
  )
    throw limit();
}
function validate(snapshot, s) {
  if (!s || s.revision !== snapshot.schemaRevision)
    return { valid: false, code: "STALE_SCHEMA", nodeId: null };
  try {
    compileWorkflow(snapshot, catalog(s.snapshot));
    return { valid: true, code: null, nodeId: null };
  } catch (e) {
    if (e instanceof WorkflowValidationError)
      return { valid: false, code: e.code, nodeId: e.nodeId };
    throw e;
  }
}
async function append(c, a, binding, m, id, rev, state, snapshot) {
  const row = await one(
    c,
    `INSERT INTO aulentis.workflow_versions(institution_id,workflow_id,revision,entity_id,schema_revision,state,snapshot,actor_subject,session_hash,membership_revision)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${columns}`,
    [
      a.institutionId,
      id,
      rev,
      snapshot.entityId,
      snapshot.schemaRevision,
      state,
      snapshot,
      a.subject,
      binding,
      m,
    ],
  );
  await c.query(
    "INSERT INTO aulentis.security_events(institution_id,actor_subject,action) VALUES($1,$2,$3)",
    [
      a.institutionId,
      a.subject,
      state === "draft" ? "workflow.draft_saved" : "workflow.published",
    ],
  );
  return row;
}
export async function workflowList(c, a) {
  await member(c, a);
  return {
    items: (
      await c.query(
        `SELECT DISTINCT ON(workflow_id) workflow_id,revision,entity_id,schema_revision,state,snapshot->>'name' AS name,created_at
   FROM aulentis.workflow_versions WHERE institution_id=$1 ORDER BY workflow_id,revision DESC LIMIT 50`,
        [a.institutionId],
      )
    ).rows,
  };
}
export async function workflowDetail(c, a, id) {
  await member(c, a);
  const t = a.institutionId,
    row = await latest(c, t, id);
  if (!row) throw missing();
  const s = await schema(c, t, row.entity_id);
  const history = (
    await c.query(
      `SELECT revision,state,schema_revision,created_at FROM aulentis.workflow_versions WHERE institution_id=$1 AND workflow_id=$2 ORDER BY revision DESC LIMIT 100`,
      [t, id],
    )
  ).rows;
  return {
    latest: row,
    history,
    fields: s ? catalog(s.snapshot) : [],
    currentSchemaRevision: s?.revision ?? null,
    validation: validate(row.snapshot, s),
  };
}
export async function workflowVersion(c, a, id, rev) {
  await member(c, a);
  if (!uuid(id) || !revision(rev) || rev < 1) throw invalid();
  const row = await one(
    c,
    `SELECT ${columns} FROM aulentis.workflow_versions WHERE institution_id=$1 AND workflow_id=$2 AND revision=$3`,
    [a.institutionId, id, rev],
  );
  if (!row) throw missing();
  return row;
}
export async function saveWorkflow(c, a, binding, id, input) {
  const m = await member(c, a),
    t = a.institutionId;
  if (
    !uuid(id) ||
    !exact(input, ["expectedRevision", "draft"]) ||
    !revision(input.expectedRevision)
  )
    throw invalid();
  let draft;
  try {
    draft = normalizeWorkflowDraft(input.draft);
  } catch (e) {
    if (e instanceof WorkflowValidationError)
      throw new SecurityError(400, e.code);
    throw e;
  }
  const prev = await latest(c, t, id);
  if ((prev?.revision ?? 0) !== input.expectedRevision) throw stale();
  if (prev && prev.entity_id !== draft.entityId) throw invalid();
  const s = await schema(c, t, draft.entityId);
  if (!s) throw missing();
  if (s.revision !== draft.schemaRevision) throw stale();
  await caps(c, t, prev);
  return append(
    c,
    a,
    binding,
    m,
    id,
    input.expectedRevision + 1,
    "draft",
    draft,
  );
}
export async function publishWorkflow(c, a, binding, id, input) {
  const m = await member(c, a),
    t = a.institutionId;
  if (
    !uuid(id) ||
    !exact(input, ["expectedRevision"]) ||
    !revision(input.expectedRevision) ||
    input.expectedRevision < 1
  )
    throw invalid();
  const row = await latest(c, t, id);
  if (!row) throw missing();
  if (row.revision !== input.expectedRevision || row.state !== "draft")
    throw stale();
  const s = await schema(c, t, row.entity_id);
  if (!s || s.revision !== row.schema_revision) throw stale();
  const result = validate(row.snapshot, s);
  if (!result.valid) throw new SecurityError(400, result.code);
  await caps(c, t, row);
  return append(
    c,
    a,
    binding,
    m,
    id,
    row.revision + 1,
    "published",
    row.snapshot,
  );
}

const triggerColumns =
  "workflow_id,trigger_id,revision,workflow_revision,kind,definition,created_at";
const triggerRevision = (v) => Number.isSafeInteger(v) && v >= 0 && v <= 30;
const badTrigger = () => new SecurityError(400, "INVALID_TRIGGER");
const triggerStale = () => new SecurityError(409, "STALE_TRIGGER");
async function pinnedWorkflow(c, a, id, rev, published = false) {
  const w = await workflowVersion(c, a, id, rev);
  if (published && w.state !== "published")
    throw new SecurityError(409, "WORKFLOW_NOT_PUBLISHED");
  const s = await schema(c, a.institutionId, w.entity_id);
  if (!s || s.revision !== w.schema_revision)
    throw new SecurityError(409, "STALE_SCHEMA");
  return { w, fields: catalog(s.snapshot) };
}
async function triggerRow(c, t, id, trigger, rev = null) {
  if (
    !uuid(id) ||
    !uuid(trigger) ||
    (rev !== null && (!triggerRevision(rev) || rev < 1))
  )
    throw badTrigger();
  return one(
    c,
    `SELECT ${triggerColumns} FROM aulentis.workflow_trigger_versions WHERE institution_id=$1 AND workflow_id=$2 AND trigger_id=$3 AND ($4::int IS NULL OR revision=$4) ORDER BY revision DESC LIMIT 1`,
    [t, id, trigger, rev],
  );
}
export async function workflowTriggers(c, a, id) {
  await member(c, a);
  const t = a.institutionId;
  if (!(await latest(c, t, id))) throw missing();
  const items = (
    await c.query(
      `SELECT DISTINCT ON(trigger_id) ${triggerColumns} FROM aulentis.workflow_trigger_versions WHERE institution_id=$1 AND workflow_id=$2 ORDER BY trigger_id,revision DESC LIMIT 10`,
      [t, id],
    )
  ).rows;
  return { catalog: TRIGGER_CATALOG, items };
}
export async function workflowTriggerVersion(c, a, id, trigger, rev) {
  await member(c, a);
  if (!triggerRevision(rev) || rev < 1) throw badTrigger();
  const row = await triggerRow(c, a.institutionId, id, trigger, rev);
  if (!row) throw missing();
  return row;
}
export async function registerWorkflowTrigger(
  c,
  a,
  binding,
  id,
  trigger,
  input,
) {
  const m = await member(c, a),
    t = a.institutionId;
  if (
    !uuid(id) ||
    !uuid(trigger) ||
    !exact(input, ["expectedRevision", "workflowRevision", "definition"]) ||
    !triggerRevision(input.expectedRevision) ||
    !revision(input.workflowRevision) ||
    input.workflowRevision < 1
  )
    throw badTrigger();
  const { w, fields } = await pinnedWorkflow(
    c,
    a,
    id,
    input.workflowRevision,
    true,
  );
  let definition;
  try {
    definition = normalizeTrigger(input.definition, fields);
  } catch (e) {
    if (e instanceof WorkflowSimulationError)
      throw new SecurityError(400, e.code);
    throw e;
  }
  // Registration additionally revalidates the graph at the pinned published schema.
  try {
    compileWorkflow(w.snapshot, fields);
  } catch (e) {
    if (e instanceof WorkflowValidationError)
      throw new SecurityError(400, e.code);
    throw e;
  }
  const prev = await triggerRow(c, t, id, trigger);
  if ((prev?.revision ?? 0) !== input.expectedRevision) throw triggerStale();
  const caps = await one(
    c,
    "SELECT count(*)::int AS versions,count(DISTINCT trigger_id) FILTER(WHERE workflow_id=$2)::int AS triggers FROM aulentis.workflow_trigger_versions WHERE institution_id=$1",
    [t, id],
  );
  if (
    caps.versions >= 500 ||
    (!prev && caps.triggers >= 10) ||
    prev?.revision >= 30
  )
    throw new SecurityError(409, "TRIGGER_LIMIT");
  const row = await one(
    c,
    `INSERT INTO aulentis.workflow_trigger_versions(institution_id,workflow_id,trigger_id,revision,workflow_revision,kind,definition,actor_subject,session_hash,membership_revision)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${triggerColumns}`,
    [
      t,
      id,
      trigger,
      input.expectedRevision + 1,
      w.revision,
      definition.kind,
      definition,
      a.subject,
      binding,
      m,
    ],
  );
  await c.query(
    "INSERT INTO aulentis.security_events(institution_id,actor_subject,action) VALUES($1,$2,'workflow.trigger_registered')",
    [t, a.subject],
  );
  return row;
}
export async function previewWorkflow(c, a, id, input) {
  await member(c, a);
  if (!uuid(id) || !input || typeof input !== "object") throw badTrigger();
  let pinned, trigger, provenance;
  if (
    input.source === "candidate" &&
    exact(input, [
      "source",
      "workflowRevision",
      "trigger",
      "event",
      "values",
      "decisions",
    ])
  ) {
    if (!revision(input.workflowRevision) || input.workflowRevision < 1)
      throw badTrigger();
    pinned = await pinnedWorkflow(c, a, id, input.workflowRevision);
    trigger = input.trigger;
    provenance = {
      source: "candidate",
      triggerId: null,
      triggerRevision: null,
    };
  } else if (
    input.source === "registered" &&
    exact(input, [
      "source",
      "triggerId",
      "triggerRevision",
      "event",
      "values",
      "decisions",
    ])
  ) {
    if (
      !uuid(input.triggerId) ||
      !triggerRevision(input.triggerRevision) ||
      input.triggerRevision < 1
    )
      throw badTrigger();
    const row = await triggerRow(
      c,
      a.institutionId,
      id,
      input.triggerId,
      input.triggerRevision,
    );
    if (!row) throw missing();
    pinned = await pinnedWorkflow(c, a, id, row.workflow_revision, true);
    trigger = row.definition;
    provenance = {
      source: "registered",
      triggerId: row.trigger_id,
      triggerRevision: row.revision,
    };
  } else throw badTrigger();
  try {
    const result = simulateWorkflow(pinned.w.snapshot, pinned.fields, {
      trigger,
      event: input.event,
      values: input.values,
      decisions: input.decisions,
    });
    return {
      ...result,
      workflowId: pinned.w.workflow_id,
      workflowRevision: pinned.w.revision,
      schemaRevision: pinned.w.schema_revision,
      ...provenance,
    };
  } catch (e) {
    if (e instanceof WorkflowSimulationError)
      throw new SecurityError(400, e.code);
    throw e;
  }
}
