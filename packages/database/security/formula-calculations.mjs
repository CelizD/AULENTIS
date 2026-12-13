// Server-only calculation service. The caller is the authenticated store, never the client.
import { createHash } from "node:crypto";
import { SecurityError, authorize, validTenant } from "./store.mjs";
import {
  compileFormula,
  FormulaValidationError,
} from "../../domain/formula.mjs";
import {
  compileFormulaGraph,
  planGraphTransition,
  planRecalculation,
  FormulaGraphError,
} from "../../domain/formula-graph.mjs";
import {
  evaluateFormulaGraph,
  FormulaEvaluationError,
} from "../../domain/formula-evaluator.mjs";
import {
  validateStudioRecord,
  StudioValidationError,
} from "../../domain/studio.mjs";

const uuid = (v) => validTenant(v) && v === v.toLowerCase();
const revision = (v, min = 1, max = 10000) =>
  Number.isSafeInteger(v) && v >= min && v <= max;
const exact = (v, keys) =>
  v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(v).length === keys.length &&
  keys.every((k) => Object.hasOwn(v, k));
const sha = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const stable = (v) =>
  Array.isArray(v)
    ? v.map(stable)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, stable(v[k])]),
        )
      : v;
const same = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
const invalid = () => new SecurityError(400, "INVALID_FORMULA");
const stale = () => new SecurityError(409, "STALE_FORMULA");
const missing = () => new SecurityError(404, "NOT_FOUND");
const limit = () => new SecurityError(409, "FORMULA_LIMIT");
const opts = { policyVersion: 1, maxOperations: 8192 };
const scalar = new Set([
  "integer",
  "decimal",
  "money",
  "text",
  "boolean",
  "date",
  "enum",
]);
const fieldsOf = (snapshot) =>
  snapshot.sections
    .flatMap((s) => s.fields)
    .filter((r) => !r.visibleWhen && scalar.has(r.field.type))
    .map((r) => r.field);
const catalog = (snapshot) =>
  fieldsOf(snapshot).map((f) => ({
    key: f.key,
    type: f.type,
    required: f.required,
    ...(f.type === "money" ? { currency: f.currency } : {}),
  }));
const scopeOf = (tenant, p) => ({
  institutionId: tenant,
  entityId: p.entity_id,
  schemaRevision: p.schema_revision,
  graphRevision: p.graph_revision,
});
const graphOf = (tenant, p, snapshot) =>
  compileFormulaGraph(scopeOf(tenant, p), catalog(snapshot), p.definitions);
async function one(c, sql, params) {
  return (await c.query(sql, params)).rows[0];
}
async function audit(c, a, action) {
  await c.query(
    "INSERT INTO aulentis.security_events(institution_id,actor_subject,action) VALUES($1,$2,$3)",
    [a.institutionId, a.subject, action],
  );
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
async function currentSchema(c, t, e) {
  const r = await one(
    c,
    `SELECT revision,snapshot FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 AND state='published'
 AND (SELECT state FROM aulentis.studio_versions WHERE institution_id=$1 AND entity_id=$2 ORDER BY revision DESC LIMIT 1)<>'retired'
 ORDER BY revision DESC LIMIT 1`,
    [t, e],
  );
  if (!r) throw missing();
  return r;
}
const publicationColumns =
  "entity_id,graph_revision,schema_revision,definitions,created_at";
async function publication(c, t, e, g = null) {
  return one(
    c,
    `SELECT ${publicationColumns} FROM aulentis.formula_publications WHERE institution_id=$1 AND entity_id=$2 AND ($3::integer IS NULL OR graph_revision=$3) ORDER BY graph_revision DESC LIMIT 1`,
    [t, e, g],
  );
}
export async function formulaCatalog(c, a, e) {
  await member(c, a);
  if (!uuid(e)) throw invalid();
  const s = await currentSchema(c, a.institutionId, e);
  const latest = await publication(c, a.institutionId, e);
  return {
    entity_id: e,
    schema_revision: s.revision,
    fields: catalog(s.snapshot),
    latest: latest ?? null,
  };
}
export async function formulaHistory(c, a, e) {
  await member(c, a);
  if (!uuid(e)) throw invalid();
  return {
    items: (
      await c.query(
        `SELECT ${publicationColumns} FROM aulentis.formula_publications WHERE institution_id=$1 AND entity_id=$2 ORDER BY graph_revision DESC LIMIT 100`,
        [a.institutionId, e],
      )
    ).rows,
  };
}
// Server derives revision and exact dependency pins; provisional graph proves acyclicity.
export function buildPublication(
  scope,
  fields,
  definitions,
  previous = [],
  maxRevisions = new Map(),
) {
  if (
    !Array.isArray(definitions) ||
    definitions.length > 40 ||
    definitions.some(
      (d) =>
        !exact(d, ["key", "source"]) ||
        typeof d.key !== "string" ||
        typeof d.source !== "string" ||
        d.source.length > 4096,
    ) ||
    new Set(definitions.map((d) => d.key)).size !== definitions.length
  )
    throw invalid();
  const wanted = new Set(definitions.map((d) => d.key));
  const prior = new Map(previous.map((d) => [d.key, d]));
  const provisional = definitions.map((d) => ({
    key: d.key,
    source: d.source,
    revision: (maxRevisions.get(d.key) ?? 0) + 1,
    schemaRevision: scope.schemaRevision,
    languageVersion: 1,
    precisionVersion: 1,
    dependencyVersions: compileFormula(d.source, fields)
      .references.filter((k) => wanted.has(k))
      .map((key) => ({ key, revision: (maxRevisions.get(key) ?? 0) + 1 })),
  }));
  const g = compileFormulaGraph(scope, fields, provisional);
  const final = new Map();
  for (const key of g.order) {
    const d = provisional.find((x) => x.key === key),
      old = prior.get(key);
    d.dependencyVersions = d.dependencyVersions.map((p) => ({
      key: p.key,
      revision: final.get(p.key).revision,
    }));
    if (
      old &&
      old.schemaRevision === d.schemaRevision &&
      old.source === d.source &&
      same(old.dependencyVersions, d.dependencyVersions)
    )
      d.revision = old.revision;
    final.set(key, d);
  }
  const result = compileFormulaGraph(scope, fields, [...final.values()]);
  return result.formulas.map(({ compiled, ...d }) => d);
}
export async function publishFormula(c, a, binding, e, input) {
  const m = await member(c, a);
  if (
    !uuid(e) ||
    !exact(input, ["schemaRevision", "expectedGraphRevision", "definitions"]) ||
    !revision(input.schemaRevision) ||
    !revision(input.expectedGraphRevision, 0, 100)
  )
    throw invalid();
  const t = a.institutionId,
    s = await currentSchema(c, t, e),
    p = await publication(c, t, e);
  if (
    s.revision !== input.schemaRevision ||
    (p?.graph_revision ?? 0) !== input.expectedGraphRevision
  )
    throw stale();
  if (input.expectedGraphRevision === 100) throw limit();
  const history = (
    await c.query(
      "SELECT definitions FROM aulentis.formula_publications WHERE institution_id=$1 AND entity_id=$2",
      [t, e],
    )
  ).rows;
  const max = new Map();
  for (const row of history)
    for (const d of row.definitions)
      max.set(d.key, Math.max(max.get(d.key) ?? 0, d.revision));
  const scope = scopeOf(t, {
    entity_id: e,
    schema_revision: s.revision,
    graph_revision: input.expectedGraphRevision + 1,
  });
  let defs;
  try {
    defs = buildPublication(
      scope,
      catalog(s.snapshot),
      input.definitions,
      p?.definitions,
      max,
    );
    if (p && p.schema_revision === s.revision) {
      const next = compileFormulaGraph(scope, catalog(s.snapshot), defs);
      planGraphTransition(graphOf(t, p, s.snapshot), next);
      if (same(p.definitions, defs))
        throw new SecurityError(409, "UNCHANGED_FORMULA");
    }
  } catch (error) {
    if (
      error instanceof FormulaValidationError ||
      error instanceof FormulaGraphError
    )
      throw invalid();
    throw error;
  }
  const count = await one(
    c,
    "SELECT count(*)::integer AS n FROM aulentis.formula_publications WHERE institution_id=$1",
    [t],
  );
  if (count.n >= 1000) throw limit();
  const published = await one(
    c,
    `INSERT INTO aulentis.formula_publications(institution_id,entity_id,graph_revision,schema_revision,definitions,actor_subject,session_hash,membership_revision) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${publicationColumns}`,
    [
      t,
      e,
      scope.graphRevision,
      s.revision,
      JSON.stringify(defs),
      a.subject,
      binding,
      m,
    ],
  );
  await audit(c, a, "formula.published");
  return published;
}
const jobColumns =
  "id,entity_id,graph_revision,schema_revision,row_count,state,error_code,created_at";
async function status(c, t, j) {
  const summary = await one(
    c,
    "SELECT count(*)::integer AS processed,count(*) FILTER(WHERE state='error')::integer AS errors FROM aulentis.formula_results WHERE institution_id=$1 AND job_id=$2",
    [t, j.id],
  );
  return {
    ...Object.fromEntries(jobColumns.split(",").map((k) => [k, j[k]])),
    ...summary,
  };
}
export async function enqueueFormula(c, a, binding, input) {
  const m = await member(c, a);
  if (
    !exact(input, [
      "entityId",
      "graphRevision",
      "recordIds",
      "idempotencyKey",
    ]) ||
    !uuid(input.entityId) ||
    !uuid(input.idempotencyKey) ||
    !revision(input.graphRevision, 1, 100) ||
    !Array.isArray(input.recordIds) ||
    input.recordIds.length < 1 ||
    input.recordIds.length > 100 ||
    input.recordIds.some((id) => !uuid(id)) ||
    new Set(input.recordIds).size !== input.recordIds.length
  )
    throw invalid();
  const t = a.institutionId,
    e = input.entityId,
    ids = [...input.recordIds].sort(),
    requestHash = sha({
      entityId: e,
      graphRevision: input.graphRevision,
      recordIds: ids,
    });
  const prior = await one(
    c,
    `SELECT ${jobColumns},request_hash,session_hash,membership_revision FROM aulentis.formula_jobs WHERE institution_id=$1 AND actor_subject=$2 AND idempotency_key=$3`,
    [t, a.subject, input.idempotencyKey],
  );
  if (prior) {
    if (
      prior.request_hash !== requestHash ||
      prior.session_hash !== binding ||
      prior.membership_revision !== m
    )
      throw new SecurityError(409, "FORMULA_IDEMPOTENCY_CONFLICT");
    return status(c, t, prior);
  }
  const s = await currentSchema(c, t, e),
    p = await publication(c, t, e);
  if (
    !p ||
    p.schema_revision !== s.revision ||
    p.graph_revision !== input.graphRevision
  )
    throw stale();
  const rows = (
    await c.query(
      `SELECT DISTINCT ON(record_id) record_id,revision,schema_revision,deleted FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 AND record_id=ANY($3::uuid[]) ORDER BY record_id,revision DESC`,
      [t, e, ids],
    )
  ).rows;
  if (
    rows.length !== ids.length ||
    rows.some((r) => r.deleted || r.schema_revision !== s.revision)
  )
    throw stale();
  const counts = await one(
    c,
    "SELECT count(*)::integer AS total,count(*) FILTER(WHERE state='queued')::integer AS queued,coalesce(sum(row_count),0)::integer AS records FROM aulentis.formula_jobs WHERE institution_id=$1",
    [t],
  );
  if (
    counts.total >= 1000 ||
    counts.queued >= 10 ||
    counts.records + rows.length > 1000
  )
    throw limit();
  const job = await one(
    c,
    `INSERT INTO aulentis.formula_jobs(institution_id,entity_id,graph_revision,schema_revision,actor_subject,session_hash,membership_revision,idempotency_key,request_hash,row_count) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${jobColumns}`,
    [
      t,
      e,
      p.graph_revision,
      s.revision,
      a.subject,
      binding,
      m,
      input.idempotencyKey,
      requestHash,
      rows.length,
    ],
  );
  for (const r of rows)
    await c.query(
      "INSERT INTO aulentis.formula_job_items(institution_id,job_id,entity_id,graph_revision,schema_revision,record_id,record_revision) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [t, job.id, e, p.graph_revision, s.revision, r.record_id, r.revision],
    );
  await audit(c, a, "formula.queued");
  return status(c, t, job);
}
export async function formulaJobs(c, a) {
  await member(c, a);
  const jobs = (
    await c.query(
      `SELECT ${jobColumns} FROM aulentis.formula_jobs WHERE institution_id=$1 AND actor_subject=$2 ORDER BY created_at DESC,id DESC LIMIT 100`,
      [a.institutionId, a.subject],
    )
  ).rows;
  return {
    items: await Promise.all(jobs.map((j) => status(c, a.institutionId, j))),
  };
}
export async function formulaJob(c, a, id, record = null) {
  await member(c, a);
  if (!uuid(id) || (record !== null && !uuid(record))) throw invalid();
  const j = await one(
    c,
    `SELECT ${jobColumns} FROM aulentis.formula_jobs WHERE institution_id=$1 AND id=$2 AND actor_subject=$3`,
    [a.institutionId, id, a.subject],
  );
  if (!j) throw missing();
  const rows =
    record === null
      ? (
          await c.query(
            "SELECT i.record_id,i.record_revision,coalesce(r.state,'pending') AS state,r.error_code FROM aulentis.formula_job_items i LEFT JOIN aulentis.formula_results r USING(institution_id,job_id,record_id) WHERE i.institution_id=$1 AND i.job_id=$2 ORDER BY i.record_id",
            [a.institutionId, id],
          )
        ).rows
      : undefined;
  const result =
    record === null
      ? null
      : await one(
          c,
          "SELECT record_id,record_revision,graph_revision,schema_revision,state,result,error_code FROM aulentis.formula_results WHERE institution_id=$1 AND job_id=$2 AND record_id=$3",
          [a.institutionId, id, record],
        );
  if (record !== null && !result) throw missing();
  if (record !== null) await audit(c, a, "formula.viewed");
  return {
    ...(await status(c, a.institutionId, j)),
    ...(rows ? { items: rows } : { outcome: result }),
  };
}
function normalized(snapshot, scope, key, value) {
  const field = fieldsOf(snapshot).find((f) => f.key === key);
  if (!field) throw new StudioValidationError("INVALID_FIELD", "destination");
  return validateStudioRecord(
    { contractVersion: 1, entityId: scope.entityId, fields: [field] },
    { [key]: value },
    { tenantId: scope.institutionId },
  )[key];
}
// Trusted DB baseline only; same schema and immutable record/publication revisions verified by caller.
// Recompile a subgraph for affected nodes; cached inputs are canonical destination values.
export function calculateRecord(graph, snapshot, raw, baseline = null) {
  const scope = graph.scope,
    rawKeys = [
      ...new Set(
        graph.edges.filter((e) => e.kind === "input").map((e) => e.from),
      ),
    ].sort();
  const values = Object.fromEntries(
    rawKeys.map((key) => [
      key,
      normalized(snapshot, scope, key, raw[key] ?? null),
    ]),
  );
  let affected = graph.order,
    previous = new Map(),
    base = null;
  if (baseline) {
    const transition = planGraphTransition(baseline.graph, graph);
    const old = new Map(baseline.result.results.map((r) => [r.key, r]));
    if (
      transition.full ||
      baseline.result.version !== 1 ||
      baseline.result.policyVersion !== 1 ||
      old.size !== baseline.graph.order.length ||
      baseline.graph.formulas.some(
        (f) =>
          old.get(f.key)?.revision !== f.revision ||
          old.get(f.key)?.result.policyVersion !== 1,
      )
    )
      throw new Error("Invalid trusted calculation baseline");
    const changed = rawKeys.filter(
      (k) => !same(raw[k] ?? null, baseline.raw[k] ?? null),
    );
    const plan = planRecalculation(graph, scope, {
      inputs: changed,
      formulas: transition.order,
    });
    affected = plan.order;
    previous = old;
    base = baseline.provenance;
  }
  const selected = new Set(affected);
  const defs = graph.formulas
    .filter((f) => selected.has(f.key))
    .map(({ compiled, dependencyVersions, ...d }) => ({
      ...d,
      dependencyVersions: dependencyVersions.filter((p) => selected.has(p.key)),
    }));
  const sub = compileFormulaGraph(scope, graph.fields, defs);
  for (const e of sub.edges.filter((e) => e.kind === "input")) {
    if (!Object.hasOwn(values, e.from)) {
      const cached = previous.get(e.from);
      if (!cached) throw new Error("Missing trusted calculation baseline");
      values[e.from] = normalized(snapshot, scope, e.from, cached.result.value);
    }
  }
  const inputs = Object.fromEntries(
    [...new Set(sub.edges.filter((e) => e.kind === "input").map((e) => e.from))]
      .sort()
      .map((k) => [k, values[k]]),
  );
  const executed = evaluateFormulaGraph(sub, scope, inputs, opts);
  const evaluated = new Map(executed.results.map((r) => [r.key, r]));
  const results = graph.order.map((key) => {
    const r = evaluated.get(key) ?? previous.get(key);
    if (!r) throw new Error("Missing calculation");
    normalized(snapshot, scope, key, r.result.value); // exact; never writes Studio or rounds to its scale.
    // Branch paths are local to the subgraph; rebase to canonical full graph order.
    return {
      ...r,
      result: {
        ...r.result,
        explanation: {
          ...r.result.explanation,
          branches: r.result.explanation.branches.map((b) => ({
            ...b,
            path: b.path.replace(
              /^formulas\.\d+\.ast/,
              "formulas." + graph.order.indexOf(key) + ".ast",
            ),
          })),
        },
      },
    };
  });
  const differences = results.map((r) => ({
    key: r.key,
    kind: !previous.has(r.key)
      ? "added"
      : same(previous.get(r.key).result.value, r.result.value)
        ? "unchanged"
        : "changed",
  }));
  for (const key of previous.keys())
    if (!graph.order.includes(key)) differences.push({ key, kind: "removed" });
  return {
    version: 1,
    policyVersion: 1,
    baseline: base,
    recalculated: [...affected],
    usedOperations: executed.usedOperations,
    results,
    differences,
  };
}
async function latestRecord(c, t, e, id) {
  return one(
    c,
    "SELECT revision,schema_revision,deleted,values_json FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 AND record_id=$3 ORDER BY revision DESC LIMIT 1",
    [t, e, id],
  );
}
async function baselineFor(c, t, j, item, snapshot) {
  const prior = await one(
    c,
    `SELECT r.job_id,r.graph_revision,r.record_revision,r.result,rr.values_json,p.definitions FROM aulentis.formula_results r
 JOIN aulentis.studio_record_revisions rr ON rr.institution_id=r.institution_id AND rr.entity_id=r.entity_id AND rr.record_id=r.record_id AND rr.revision=r.record_revision
 JOIN aulentis.formula_publications p ON p.institution_id=r.institution_id AND p.entity_id=r.entity_id AND p.graph_revision=r.graph_revision
 JOIN aulentis.formula_jobs j ON j.institution_id=r.institution_id AND j.id=r.job_id
 WHERE j.actor_subject=$8 AND r.institution_id=$1 AND r.entity_id=$2 AND r.record_id=$3 AND r.schema_revision=$4 AND r.graph_revision<=$5 AND r.record_revision<=$6 AND r.state='calculated' AND r.job_id<>$7
 ORDER BY r.graph_revision DESC,r.record_revision DESC,r.created_at DESC,r.job_id DESC LIMIT 1`,
    [
      t,
      j.entity_id,
      item.record_id,
      j.schema_revision,
      j.graph_revision,
      item.record_revision,
      j.id,
      j.actor_subject,
    ],
  );
  if (!prior) return null;
  return {
    graph: graphOf(
      t,
      {
        ...j,
        graph_revision: prior.graph_revision,
        definitions: prior.definitions,
      },
      snapshot,
    ),
    raw: prior.values_json,
    result: prior.result,
    provenance: {
      jobId: prior.job_id,
      graphRevision: prior.graph_revision,
      recordRevision: prior.record_revision,
    },
  };
}
/** One committed item per transaction; concurrent/restarted workers cannot duplicate results. */
export async function processFormulaJob(pool, t) {
  if (!uuid(t)) throw invalid();
  const c = await pool.connect();
  let discard = false;
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('app.institution_id',$1,true)", [t]);
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,80402))", [
      t,
    ]);
    const j = await one(
      c,
      "SELECT * FROM aulentis.formula_jobs WHERE institution_id=$1 AND state='queued' ORDER BY created_at,id LIMIT 1 FOR UPDATE",
      [t],
    );
    if (!j) {
      await c.query("COMMIT");
      return false;
    }
    const check = await one(
      c,
      "SELECT aulentis.formula_actor($1,$2,$3,$4) AS allowed,aulentis.formula_schema_current($1,$5,$6) AS current",
      [
        t,
        j.actor_subject,
        j.session_hash,
        j.membership_revision,
        j.entity_id,
        j.schema_revision,
      ],
    );
    if (!check.allowed || !check.current) {
      await c.query(
        "UPDATE aulentis.formula_jobs SET state='failed',error_code=$3 WHERE institution_id=$1 AND id=$2",
        [t, j.id, check.allowed ? "STALE_SCHEMA" : "STALE_AUTHORIZATION"],
      );
      await c.query("COMMIT");
      return true;
    }
    const item = await one(
      c,
      `SELECT i.record_id,i.record_revision FROM aulentis.formula_job_items i WHERE i.institution_id=$1 AND i.job_id=$2 AND NOT EXISTS(SELECT 1 FROM aulentis.formula_results r WHERE r.institution_id=i.institution_id AND r.job_id=i.job_id AND r.record_id=i.record_id) ORDER BY i.record_id LIMIT 1`,
      [t, j.id],
    );
    if (!item) throw new Error("Invalid job journal");
    const r = await latestRecord(c, t, j.entity_id, item.record_id);
    let outcome = null,
      error = null;
    if (
      !r ||
      r.deleted ||
      r.revision !== item.record_revision ||
      r.schema_revision !== j.schema_revision
    )
      error = "STALE_RECORD";
    else {
      const s = await currentSchema(c, t, j.entity_id),
        p = await publication(c, t, j.entity_id, j.graph_revision),
        graph = graphOf(t, p, s.snapshot);
      try {
        const baseline = await baselineFor(c, t, j, item, s.snapshot);
        outcome = calculateRecord(graph, s.snapshot, r.values_json, baseline);
        if (Buffer.byteLength(JSON.stringify(outcome)) > 450000) {
          outcome = null;
          error = "RESULT_LIMIT";
        }
      } catch (e) {
        if (e instanceof FormulaEvaluationError) error = "FORMULA_ERROR";
        else if (e instanceof StudioValidationError)
          error = "DESTINATION_INVALID";
        else throw e;
      }
    }
    await c.query(
      "INSERT INTO aulentis.formula_results(institution_id,job_id,entity_id,graph_revision,schema_revision,record_id,record_revision,state,result,error_code) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [
        t,
        j.id,
        j.entity_id,
        j.graph_revision,
        j.schema_revision,
        item.record_id,
        item.record_revision,
        error ? "error" : "calculated",
        outcome === null ? null : JSON.stringify(outcome),
        error,
      ],
    );
    const done = await one(
      c,
      "SELECT count(*)::integer AS n FROM aulentis.formula_results WHERE institution_id=$1 AND job_id=$2",
      [t, j.id],
    );
    if (done.n === j.row_count)
      await c.query(
        "UPDATE aulentis.formula_jobs SET state='completed' WHERE institution_id=$1 AND id=$2",
        [t, j.id],
      );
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
