import { authorize, SecurityError } from "./store.mjs";
import {
  templateScopes,
  templateScope,
  defaultTemplate,
  renderTemplate,
} from "../../domain/notification-templates.mjs";
const invalid = () => new SecurityError(400, "INVALID_NOTIFICATION_TEMPLATE");
const one = async (c, sql, args) => (await c.query(sql, args)).rows[0];
const exact = (v, keys) =>
  v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(v).length === keys.length &&
  keys.every((k) => Object.hasOwn(v, k));
const scopeKeys = ["event", "channel", "locale"];
const fields = [...scopeKeys, "subject", "body"];
const scopeOf = ({ event, channel, locale }) => ({ event, channel, locale });
const safe = (fn) => {
  try {
    return fn();
  } catch (e) {
    if (e instanceof TypeError) throw invalid();
    throw e;
  }
};
const revisionValid = (n) =>
  Number.isSafeInteger(n) && n >= 0 && n <= 2147483647;
const columns = "event_type AS event,channel,locale,revision,subject,body";
async function admin(c, a) {
  authorize(a, "studio.manage", true);
  const m = await one(
    c,
    "SELECT revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND role='admin' AND active",
    [a.institutionId, a.subject],
  );
  if (!m) throw new SecurityError(403, "ACCESS_DENIED");
  return m.revision;
}
export async function listNotificationTemplates(c, a) {
  await admin(c, a);
  const rows = (
    await c.query(
      `SELECT DISTINCT ON(event_type,channel,locale) ${columns} FROM aulentis.notification_templates WHERE institution_id=$1 ORDER BY event_type,channel,locale,revision DESC`,
      [a.institutionId],
    )
  ).rows;
  return {
    contractVersion: 1,
    templates: templateScopes.map((scope) => {
      const row =
        rows.find(
          (r) =>
            r.event === scope.event &&
            r.channel === scope.channel &&
            r.locale === scope.locale,
        ) ?? defaultTemplate(scope);
      return { ...row, ...templateScope(scope) };
    }),
  };
}
export async function readNotificationTemplate(c, a, input) {
  await admin(c, a);
  if (
    !exact(input, [...scopeKeys, "revision"]) ||
    !revisionValid(input.revision)
  )
    throw invalid();
  const scope = scopeOf(input),
    meta = safe(() => templateScope(scope));
  const row =
    input.revision === 0
      ? defaultTemplate(scope)
      : await one(
          c,
          `SELECT ${columns} FROM aulentis.notification_templates WHERE institution_id=$1 AND event_type=$2 AND channel=$3 AND locale=$4 AND revision=$5`,
          [
            a.institutionId,
            input.event,
            input.channel,
            input.locale,
            input.revision,
          ],
        );
  if (!row) throw new SecurityError(404, "NOT_FOUND");
  return { ...row, ...meta };
}
export async function previewNotificationTemplate(c, a, input) {
  await admin(c, a);
  if (!exact(input, [...fields, "scenario"])) throw invalid();
  return {
    contractVersion: 1,
    mode: "preview",
    effectsApplied: false,
    ...scopeOf(input),
    scenario: input.scenario,
    ...safe(() => renderTemplate(input, input.scenario)),
  };
}
export async function saveNotificationTemplate(c, a, binding, input) {
  const membershipRevision = await admin(c, a);
  if (
    !exact(input, [...fields, "expectedRevision"]) ||
    !revisionValid(input.expectedRevision) ||
    input.expectedRevision === 2147483647
  )
    throw invalid();
  safe(() => {
    for (const scenario of templateScope(input).scenarios)
      renderTemplate(input, scenario);
  });
  const args = [a.institutionId, input.event, input.channel, input.locale];
  // Acquire same lock as SQL guard before CAS to make competing saves deterministic.
  await c.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1::text,80403))",
    [a.institutionId],
  );
  const prior = await one(
    c,
    "SELECT coalesce(max(revision),0)::int AS revision FROM aulentis.notification_templates WHERE institution_id=$1 AND event_type=$2 AND channel=$3 AND locale=$4",
    args,
  );
  if (prior.revision !== input.expectedRevision)
    throw new SecurityError(409, "STALE_TEMPLATE");
  return one(
    c,
    `INSERT INTO aulentis.notification_templates(institution_id,event_type,channel,locale,revision,subject,body,actor_subject,membership_revision,session_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${columns}`,
    [
      ...args,
      prior.revision + 1,
      input.subject,
      input.body,
      a.subject,
      membershipRevision,
      binding,
    ],
  );
}
