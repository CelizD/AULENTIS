import { randomUUID } from "node:crypto";
import { authorize, SecurityError, validTenant } from "./store.mjs";
import { advanceWorkflowAction } from "./workflow-runs.mjs";

const one = async (c, sql, values) => (await c.query(sql, values)).rows[0];
const columns =
  "job_id,run_id,run_revision,node_id,kind,state,attempts,available_at,lease_until,error_code,created_at";
const valid = (v) => validTenant(v) && v === v.toLowerCase();
const bad = () => new SecurityError(400, "INVALID_FLOW_REQUEST");
async function tx(pool, t, fn) {
  if (!valid(t)) throw bad();
  const c = await pool.connect();
  let discard = false;
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('app.institution_id',$1,true)", [t]);
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,80402))", [
      t,
    ]);
    const active = await one(
      c,
      "SELECT id FROM aulentis.institutions WHERE id=$1 AND active",
      [t],
    );
    const result = active ? await fn(c) : null;
    await c.query("COMMIT");
    return result;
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
export async function claimWorkflowAction(
  pool,
  tenant,
  { leaseMs = 30000 } = {},
) {
  if (!Number.isSafeInteger(leaseMs) || leaseMs < 1000 || leaseMs > 60000)
    throw bad();
  return tx(pool, tenant, async (c) => {
    const job = await one(
      c,
      "SELECT job_id,attempts,state FROM aulentis.workflow_action_jobs WHERE institution_id=$1 AND ((state='queued' AND available_at<=clock_timestamp()) OR (state='leased' AND lease_until<=clock_timestamp())) ORDER BY available_at,created_at,job_id LIMIT 1 FOR UPDATE",
      [tenant],
    );
    if (!job) return null;
    if (job.attempts === 3) {
      const terminal = await one(
        c,
        "UPDATE aulentis.workflow_action_jobs SET state='dead_letter',lease_token=NULL,lease_until=NULL,error_code='LEASE_EXHAUSTED' WHERE institution_id=$1 AND job_id=$2 RETURNING " +
          columns,
        [tenant, job.job_id],
      );
      await advanceWorkflowAction(c, tenant, terminal);
      return { kind: "dead_letter" };
    }
    const token = randomUUID();
    const leased = await one(
      c,
      "UPDATE aulentis.workflow_action_jobs SET state='leased',attempts=attempts+1,lease_token=$3,lease_until=clock_timestamp()+$4::integer*interval '1 millisecond',error_code=NULL WHERE institution_id=$1 AND job_id=$2 RETURNING attempts",
      [tenant, job.job_id, token, leaseMs],
    );
    return {
      kind: "leased",
      jobId: job.job_id,
      leaseToken: token,
      attempt: leased.attempts,
    };
  });
}
export async function finishWorkflowAction(
  pool,
  tenant,
  jobId,
  leaseToken,
  { outcome = "delivered" } = {},
) {
  if (
    !valid(jobId) ||
    !valid(leaseToken) ||
    !["delivered", "retry"].includes(outcome)
  )
    throw bad();
  const result = await tx(pool, tenant, async (c) => {
    const job = await one(
      c,
      "SELECT " +
        columns +
        " FROM aulentis.workflow_action_jobs WHERE institution_id=$1 AND job_id=$2 AND state='leased' AND lease_token=$3 AND lease_until>clock_timestamp() FOR UPDATE",
      [tenant, jobId, leaseToken],
    );
    if (!job) return false;
    if (outcome === "delivered") {
      // Internal durable receipt only; no network calls or arbitrary code.
      await c.query(
        "INSERT INTO aulentis.workflow_action_effects(institution_id,job_id,run_id,kind,lease_token) VALUES($1,$2,$3,$4,$5)",
        [tenant, jobId, job.run_id, job.kind, leaseToken],
      );
    }
    const state =
      outcome === "delivered"
        ? "delivered"
        : job.attempts === 3
          ? "dead_letter"
          : "queued";
    const error =
      state === "queued"
        ? "WORKER_RETRY"
        : state === "dead_letter"
          ? "WORKER_EXHAUSTED"
          : null;
    const updated = await one(
      c,
      "UPDATE aulentis.workflow_action_jobs SET state=$3,lease_token=NULL,lease_until=NULL,error_code=$4,available_at=CASE WHEN $3='queued' THEN clock_timestamp()+$5::integer*interval '1 second' ELSE available_at END WHERE institution_id=$1 AND job_id=$2 RETURNING " +
        columns,
      [tenant, jobId, state, error, 2 ** (job.attempts - 1)],
    );
    if (state !== "queued") await advanceWorkflowAction(c, tenant, updated);
    return true;
  });
  return result === true;
}
export async function processWorkflowAction(pool, tenant) {
  const claim = await claimWorkflowAction(pool, tenant);
  if (!claim) return false;
  if (claim.kind === "leased") {
    try {
      await finishWorkflowAction(pool, tenant, claim.jobId, claim.leaseToken);
    } catch {
      // An uncommitted delivery is rolled back. Retry only with the still-current lease.
      // If the database is down, the persisted lease eventually expires.
      await finishWorkflowAction(pool, tenant, claim.jobId, claim.leaseToken, {
        outcome: "retry",
      });
    }
  }
  return true;
}
export async function workflowActionJobs(c, a) {
  authorize(a, "studio.manage", true);
  const items = (
    await c.query(
      "SELECT " +
        columns +
        " FROM aulentis.workflow_action_jobs WHERE institution_id=$1 ORDER BY created_at DESC,job_id LIMIT 100",
      [a.institutionId],
    )
  ).rows;
  const counts = (
    await c.query(
      "SELECT state,count(*)::integer AS count FROM aulentis.workflow_action_jobs WHERE institution_id=$1 GROUP BY state ORDER BY state",
      [a.institutionId],
    )
  ).rows;
  return { items, counts };
}
export async function cancelWorkflowAction(c, a, binding, id, input) {
  authorize(a, "studio.manage", true);
  if (
    !valid(id) ||
    !input ||
    typeof input !== "object" ||
    Object.keys(input).length !== 1 ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 1 ||
    input.expectedRevision > 30
  )
    throw bad();
  const t = a.institutionId;
  const job = await one(
    c,
    "SELECT " +
      columns +
      " FROM aulentis.workflow_action_jobs WHERE institution_id=$1 AND job_id=$2 FOR UPDATE",
    [t, id],
  );
  if (!job) throw new SecurityError(404, "NOT_FOUND");
  if (job.run_revision !== input.expectedRevision)
    throw new SecurityError(409, "STALE_RUN");
  if (job.state === "cancelled")
    return { jobId: id, state: "cancelled", replayed: true };
  if (!["queued", "leased"].includes(job.state))
    throw new SecurityError(409, "STALE_RUN");
  const member = await one(
    c,
    "SELECT revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND active AND role='admin'",
    [t, a.subject],
  );
  if (!member) throw new SecurityError(403, "ACCESS_DENIED");
  const cancelled = await one(
    c,
    "UPDATE aulentis.workflow_action_jobs SET state='cancelled',lease_token=NULL,lease_until=NULL,error_code='CANCELLED',cancelled_by=$3,cancel_session_hash=$4,cancel_revision=$5 WHERE institution_id=$1 AND job_id=$2 RETURNING " +
      columns,
    [t, id, a.subject, binding, member.revision],
  );
  await advanceWorkflowAction(c, t, cancelled);
  return { jobId: id, state: "cancelled", replayed: false };
}
