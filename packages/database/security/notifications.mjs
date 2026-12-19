import { authorize, SecurityError, validTenant } from "./store.mjs";
import {
  notificationEvents,
  notificationChannels,
  notificationEvent,
  effectiveNotificationPreference,
  planNotificationAudience,
} from "../../domain/notification-policy.mjs";

const exact = (v, keys) =>
  v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(v).length === keys.length &&
  keys.every((k) => Object.hasOwn(v, k));
const invalid = () => new SecurityError(400, "INVALID_NOTIFICATION_REQUEST");
const missing = () => new SecurityError(404, "NOT_FOUND");
const forbidden = () => new SecurityError(403, "ACCESS_DENIED");
const one = async (c, sql, args) => (await c.query(sql, args)).rows[0];
const roles = ["admin", "reviewer", "requester"];
async function actor(c, a) {
  if (!a.mfa || !roles.includes(a.role)) throw forbidden();
  const m = await one(
    c,
    "SELECT revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND role=$3 AND active",
    [a.institutionId, a.subject, a.role],
  );
  if (!m) throw forbidden();
  return m.revision;
}
const preferenceQuery =
  "SELECT DISTINCT ON(subject,event_type,channel) subject,event_type,channel,revision,enabled FROM aulentis.notification_preferences WHERE institution_id=$1 AND subject=ANY($2::text[]) ORDER BY subject,event_type,channel,revision DESC";
async function preferences(c, t, subjects) {
  if (!subjects.length) return [];
  return (await c.query(preferenceQuery, [t, subjects])).rows;
}

export async function notificationPreferences(c, a) {
  await actor(c, a);
  const saved = await preferences(c, a.institutionId, [a.subject]);
  return {
    contractVersion: 1,
    events: notificationEvents,
    preferences: notificationEvents.flatMap(({ event }) =>
      notificationChannels.map((channel) => ({
        event,
        channel,
        ...effectiveNotificationPreference(
          channel,
          saved.find((p) => p.event_type === event && p.channel === channel),
        ),
      })),
    ),
  };
}

export async function setNotificationPreference(c, a, binding, input) {
  const membershipRevision = await actor(c, a);
  if (
    !exact(input, ["event", "channel", "enabled", "expectedRevision"]) ||
    !notificationEvent(input.event) ||
    !notificationChannels.includes(input.channel) ||
    typeof input.enabled !== "boolean" ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0 ||
    input.expectedRevision >= 2147483647
  )
    throw invalid();
  const p = [a.institutionId, a.subject, input.event, input.channel];
  const previous = await one(
    c,
    "SELECT coalesce(max(revision),0)::int AS revision FROM aulentis.notification_preferences WHERE institution_id=$1 AND subject=$2 AND event_type=$3 AND channel=$4",
    p,
  );
  if (previous.revision !== input.expectedRevision)
    throw new SecurityError(409, "STALE_PREFERENCE");
  const row = await one(
    c,
    "INSERT INTO aulentis.notification_preferences(institution_id,subject,event_type,channel,revision,enabled,membership_revision,session_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING event_type AS event,channel,revision,enabled",
    [...p, previous.revision + 1, input.enabled, membershipRevision, binding],
  );
  return row;
}

// One source per event, derived from persisted F09 state. No client-supplied audience,
// body, delivery address, scope or tenant. No outbound effect in F10.01.
export async function previewNotificationAudience(c, a, input) {
  authorize(a, "studio.manage", true);
  await actor(c, a);
  return resolveNotificationAudience(c, a.institutionId, input);
}

// Worker uses the same authoritative checks in a tenant-locked transaction.
export async function resolveNotificationAudience(c, tenant, input) {
  if (
    !exact(input, ["event", "sourceId"]) ||
    !notificationEvent(input.event) ||
    !validTenant(input.sourceId) ||
    input.sourceId !== input.sourceId.toLowerCase()
  )
    throw invalid();
  const t = tenant,
    args = [t, input.sourceId];
  let candidates;
  if (input.event === "workflow.task_pending") {
    const source = await one(
      c,
      `SELECT t.task_id FROM aulentis.workflow_tasks t
      JOIN LATERAL (SELECT state,task_id FROM aulentis.workflow_run_transitions v WHERE v.institution_id=t.institution_id AND v.run_id=t.run_id ORDER BY revision DESC LIMIT 1) v ON v.task_id=t.task_id AND v.state='waiting_task'
      WHERE t.institution_id=$1 AND t.task_id=$2`,
      args,
    );
    if (!source) throw missing();
    // The F09 inbox/decision authorization function is the source of truth for
    // delegation, expiry, escalation, role and membership revision.
    candidates = (
      await c.query(
        `SELECT m.subject,m.revision
      FROM aulentis.workflow_tasks t JOIN aulentis.workflow_runs r USING(institution_id,run_id)
      JOIN aulentis.memberships m ON m.institution_id=t.institution_id AND m.role=t.assigned_role AND m.active
      WHERE t.institution_id=$1 AND t.task_id=$2
        AND (t.kind<>'approval' OR m.subject NOT IN (r.actor_subject,r.requester_subject))
        AND aulentis.workflow_task_actor(t.institution_id,t.task_id,m.subject,m.role,m.revision)
      ORDER BY m.subject`,
        args,
      )
    ).rows;
    // One pending task must never fan out to multiple effective actors; deny on ambiguity.
    if (candidates.length > 1)
      throw new SecurityError(409, "AMBIGUOUS_AUDIENCE");
  } else {
    const source =
      input.event === "workflow.run_finished"
        ? await one(
            c,
            `SELECT r.requester_subject,r.requester_revision FROM aulentis.workflow_runs r
           JOIN LATERAL (SELECT state FROM aulentis.workflow_run_transitions v WHERE v.institution_id=r.institution_id AND v.run_id=r.run_id ORDER BY revision DESC LIMIT 1) v ON v.state IN ('completed','failed','cancelled')
           WHERE r.institution_id=$1 AND r.run_id=$2`,
            args,
          )
        : await one(
            c,
            `SELECT r.requester_subject,r.requester_revision FROM aulentis.workflow_action_effects e
           JOIN aulentis.workflow_action_jobs j USING(institution_id,run_id,job_id)
           JOIN aulentis.workflow_runs r USING(institution_id,run_id)
           WHERE e.institution_id=$1 AND e.job_id=$2 AND e.kind='notification_requested' AND j.kind='notification_requested' AND j.state='delivered'`,
            args,
          );
    if (!source) throw missing();
    candidates = (
      await c.query(
        "SELECT subject,revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND revision=$3 AND role='requester' AND active",
        [t, source.requester_subject, source.requester_revision],
      )
    ).rows;
  }
  const saved = await preferences(
    c,
    t,
    candidates.map((m) => m.subject),
  );
  return {
    contractVersion: 1,
    mode: "preview",
    event: input.event,
    sourceId: input.sourceId,
    eventKey: input.event + ":" + input.sourceId,
    recipients: planNotificationAudience(input.event, candidates, saved),
    effectsApplied: false,
  };
}
