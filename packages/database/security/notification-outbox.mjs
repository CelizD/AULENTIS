import { randomUUID, createHash } from "node:crypto";
import { SecurityError, authorize, validTenant } from "./store.mjs";
import { resolveNotificationAudience } from "./notifications.mjs";
import {
  defaultTemplate,
  renderTemplate,
} from "../../domain/notification-templates.mjs";

const one = async (c, sql, args) => (await c.query(sql, args)).rows[0];
const valid = (v) => validTenant(v) && v === v.toLowerCase();
const invalid = () => new SecurityError(400, "INVALID_NOTIFICATION_DELIVERY");
const absent = () => new SecurityError(404, "NOT_FOUND");
const metadata =
  "delivery_id,event_type,source_id,channel,locale,template_revision,state,attempts,replay_count,available_at,lease_until,error_code,created_at";
async function tx(pool, t, fn) {
  if (!valid(t)) throw invalid();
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
async function audience(c, t, event, source) {
  try {
    return (
      await resolveNotificationAudience(c, t, { event, sourceId: source })
    ).recipients;
  } catch (e) {
    if (e instanceof SecurityError && e.status === 404) return [];
    throw e;
  }
}
// Transactional planning: crash rolls back jobs and planned_at together.
export async function planNotificationEvent(pool, t) {
  return tx(pool, t, async (c) => {
    const row = await one(
      c,
      "SELECT event_type,source_id FROM aulentis.notification_outbox WHERE institution_id=$1 AND planned_at IS NULL ORDER BY created_at,event_type,source_id LIMIT 1 FOR UPDATE",
      [t],
    );
    if (!row) return null;
    let recipients, code;
    try {
      recipients = await audience(c, t, row.event_type, row.source_id);
      code = recipients.length ? "PLANNED" : "NO_AUDIENCE";
    } catch (e) {
      if (
        !(e instanceof SecurityError) ||
        e.status !== 409 ||
        e.message !== "AMBIGUOUS_AUDIENCE"
      )
        throw e;
      recipients = [];
      code = "AMBIGUOUS_AUDIENCE";
    }
    const locale =
      (
        await one(
          c,
          "SELECT locale FROM aulentis.institution_settings WHERE institution_id=$1 ORDER BY version DESC LIMIT 1",
          [t],
        )
      )?.locale ?? "es-MX";
    for (const r of recipients) {
      const rev =
        (
          await one(
            c,
            "SELECT revision FROM aulentis.notification_templates WHERE institution_id=$1 AND event_type=$2 AND channel=$3 AND locale=$4 ORDER BY revision DESC LIMIT 1",
            [t, row.event_type, r.channel, locale],
          )
        )?.revision ?? 0;
      await c.query(
        "INSERT INTO aulentis.notification_deliveries(institution_id,event_type,source_id,subject,membership_revision,preference_revision,channel,locale,template_revision) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (institution_id,event_type,source_id,subject,channel) DO NOTHING",
        [
          t,
          row.event_type,
          row.source_id,
          r.subject,
          r.membershipRevision,
          r.preferenceRevision,
          r.channel,
          locale,
          rev,
        ],
      );
    }
    await c.query(
      "UPDATE aulentis.notification_outbox SET planned_at=clock_timestamp(),plan_code=$4 WHERE institution_id=$1 AND event_type=$2 AND source_id=$3",
      [t, row.event_type, row.source_id, code],
    );
    return { kind: "planned", deliveryCount: recipients.length };
  });
}
async function circuitFailure(c, t, channel) {
  await c.query(
    `INSERT INTO aulentis.notification_circuits(institution_id,channel,failures,open_until) VALUES($1,$2,1,NULL)
    ON CONFLICT(institution_id,channel) DO UPDATE SET failures=least(3,aulentis.notification_circuits.failures+1),open_until=CASE WHEN aulentis.notification_circuits.failures>=2 THEN clock_timestamp()+interval '10 seconds' ELSE NULL END`,
    [t, channel],
  );
}
async function circuitSuccess(c, t, channel) {
  await c.query(
    "UPDATE aulentis.notification_circuits SET failures=0,open_until=NULL WHERE institution_id=$1 AND channel=$2",
    [t, channel],
  );
}
export async function claimNotificationDelivery(
  pool,
  t,
  { leaseMs = 30000 } = {},
) {
  if (!Number.isSafeInteger(leaseMs) || leaseMs < 1000 || leaseMs > 60000)
    throw invalid();
  return tx(pool, t, async (c) => {
    // Expired final leases must become terminal even if the breaker is open.
    const row = await one(
      c,
      `SELECT d.delivery_id,d.channel,d.attempts,d.state FROM aulentis.notification_deliveries d
      LEFT JOIN aulentis.notification_circuits b ON b.institution_id=d.institution_id AND b.channel=d.channel
      WHERE d.institution_id=$1 AND ((d.state='queued' AND d.available_at<=clock_timestamp()) OR (d.state='leased' AND d.lease_until<=clock_timestamp()))
      AND ((d.state='leased' AND d.attempts=3) OR ((b.open_until IS NULL OR b.open_until<=clock_timestamp())
      AND NOT EXISTS(SELECT 1 FROM aulentis.notification_deliveries l WHERE l.institution_id=d.institution_id AND l.channel=d.channel AND l.state='leased' AND l.lease_until>clock_timestamp())))
      ORDER BY d.available_at,d.created_at,d.delivery_id LIMIT 1 FOR UPDATE OF d`,
      [t],
    );
    if (!row) return null;
    if (row.attempts === 3) {
      await c.query(
        "UPDATE aulentis.notification_deliveries SET state='dead_letter',lease_token=NULL,lease_until=NULL,error_code='LEASE_EXHAUSTED' WHERE institution_id=$1 AND delivery_id=$2",
        [t, row.delivery_id],
      );
      await circuitFailure(c, t, row.channel);
      return { kind: "dead_letter", deliveryId: row.delivery_id };
    }
    // An expired lease consumes an attempt even if the process crashed before ack.
    if (row.state === "leased") {
      await circuitFailure(c, t, row.channel);
      const breaker = await one(
        c,
        "SELECT open_until>clock_timestamp() AS opened FROM aulentis.notification_circuits WHERE institution_id=$1 AND channel=$2",
        [t, row.channel],
      );
      if (breaker?.opened) {
        await c.query(
          "UPDATE aulentis.notification_deliveries SET state='queued',lease_token=NULL,lease_until=NULL,error_code='ADAPTER_RETRY',available_at=clock_timestamp()+interval '1 second' WHERE institution_id=$1 AND delivery_id=$2",
          [t, row.delivery_id],
        );
        return { kind: "deferred" };
      }
    }
    const token = randomUUID();
    await c.query(
      "UPDATE aulentis.notification_deliveries SET state='leased',attempts=attempts+1,lease_token=$3,lease_until=clock_timestamp()+$4::int*interval '1 millisecond',error_code=NULL WHERE institution_id=$1 AND delivery_id=$2",
      [t, row.delivery_id, token, leaseMs],
    );
    return {
      kind: "leased",
      deliveryId: row.delivery_id,
      leaseToken: token,
      attempt: row.attempts + 1,
    };
  });
}
async function permitted(c, t, row) {
  let current;
  try {
    current = await audience(c, t, row.event_type, row.source_id);
  } catch (e) {
    if (e instanceof SecurityError && e.status === 409) return false;
    throw e;
  }
  return current.some(
    (r) =>
      r.subject === row.subject &&
      r.channel === row.channel &&
      r.membershipRevision === row.membership_revision &&
      r.preferenceRevision === row.preference_revision,
  );
}
export async function finishNotificationDelivery(
  pool,
  t,
  id,
  token,
  { outcome = "delivered" } = {},
) {
  if (!valid(id) || !valid(token) || !["delivered", "retry"].includes(outcome))
    throw invalid();
  return (
    (await tx(pool, t, async (c) => {
      const row = await one(
        c,
        `SELECT d.*,o.scenario FROM aulentis.notification_deliveries d JOIN aulentis.notification_outbox o USING(institution_id,event_type,source_id)
      WHERE d.institution_id=$1 AND d.delivery_id=$2 AND d.state='leased' AND d.lease_token=$3 AND d.lease_until>clock_timestamp() FOR UPDATE OF d`,
        [t, id, token],
      );
      if (!row) return false;
      let state,
        error = null,
        delay = 0;
      if (!(await permitted(c, t, row))) {
        state = "suppressed";
        error = "AUDIENCE_CHANGED";
      } else if (outcome === "retry") {
        state = row.attempts === 3 ? "dead_letter" : "queued";
        error = state === "queued" ? "ADAPTER_RETRY" : "ADAPTER_EXHAUSTED";
        delay = 2 ** (row.attempts - 1);
        await circuitFailure(c, t, row.channel);
      } else {
        const scope = {
          event: row.event_type,
          channel: row.channel,
          locale: row.locale,
        };
        const template =
          row.template_revision === 0
            ? defaultTemplate(scope)
            : await one(
                c,
                "SELECT event_type AS event,channel,locale,revision,subject,body FROM aulentis.notification_templates WHERE institution_id=$1 AND event_type=$2 AND channel=$3 AND locale=$4 AND revision=$5",
                [
                  t,
                  row.event_type,
                  row.channel,
                  row.locale,
                  row.template_revision,
                ],
              );
        let rendered;
        try {
          if (!template) throw new TypeError("Missing pinned template");
          rendered = renderTemplate(template, row.scenario);
        } catch (e) {
          if (!(e instanceof TypeError)) throw e;
          state = "dead_letter";
          error = "TEMPLATE_INVALID";
        }
        if (rendered) {
          // Synthetic adapter: receipt and delivery state commit in the SAME transaction.
          // No email provider or external side effects, no stored message text.
          const digest = createHash("sha256")
            .update(JSON.stringify(rendered))
            .digest("hex");
          await c.query(
            "INSERT INTO aulentis.notification_delivery_receipts(institution_id,delivery_id,lease_token,content_hash) VALUES($1,$2,$3,$4)",
            [t, id, token, digest],
          );
          state = "delivered";
          await circuitSuccess(c, t, row.channel);
        }
      }
      await c.query(
        "UPDATE aulentis.notification_deliveries SET state=$3,lease_token=NULL,lease_until=NULL,error_code=$4,available_at=CASE WHEN $3='queued' THEN clock_timestamp()+$5::int*interval '1 second' ELSE available_at END WHERE institution_id=$1 AND delivery_id=$2",
        [t, id, state, error, delay],
      );
      return true;
    })) === true
  );
}
export async function processNotificationDelivery(pool, t) {
  const plan = await planNotificationEvent(pool, t);
  const claim = await claimNotificationDelivery(pool, t);
  if (claim?.kind === "leased") {
    try {
      await finishNotificationDelivery(
        pool,
        t,
        claim.deliveryId,
        claim.leaseToken,
      );
    } catch {
      await finishNotificationDelivery(
        pool,
        t,
        claim.deliveryId,
        claim.leaseToken,
        { outcome: "retry" },
      );
    }
  }
  return Boolean(plan || claim);
}
export async function listNotificationDeliveries(c, a) {
  authorize(a, "studio.manage", true);
  const t = a.institutionId;
  const items = (
    await c.query(
      "SELECT " +
        metadata +
        " FROM aulentis.notification_deliveries WHERE institution_id=$1 ORDER BY created_at DESC,delivery_id LIMIT 100",
      [t],
    )
  ).rows;
  const counts = (
    await c.query(
      "SELECT state,count(*)::int AS count FROM aulentis.notification_deliveries WHERE institution_id=$1 GROUP BY state ORDER BY state",
      [t],
    )
  ).rows;
  const circuits = (
    await c.query(
      "SELECT channel,failures,open_until FROM aulentis.notification_circuits WHERE institution_id=$1 ORDER BY channel",
      [t],
    )
  ).rows;
  const pending = (
    await one(
      c,
      "SELECT count(*)::int AS count FROM aulentis.notification_outbox WHERE institution_id=$1 AND planned_at IS NULL",
      [t],
    )
  ).count;
  return {
    contractVersion: 1,
    mode: "synthetic",
    pending,
    counts,
    circuits,
    items,
  };
}
export async function replayNotificationDelivery(c, a, binding, id, input) {
  authorize(a, "studio.manage", true);
  if (
    !valid(id) ||
    !input ||
    Object.keys(input).length !== 1 ||
    input.expectedReplayCount !== 0
  )
    throw invalid();
  const t = a.institutionId;
  const row = await one(
    c,
    "SELECT * FROM aulentis.notification_deliveries WHERE institution_id=$1 AND delivery_id=$2 FOR UPDATE",
    [t, id],
  );
  if (!row) throw absent();
  if (
    row.state !== "dead_letter" ||
    row.replay_count !== 0 ||
    !(await permitted(c, t, row))
  )
    throw new SecurityError(409, "NOT_REPLAYABLE");
  const member = await one(
    c,
    "SELECT revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2 AND active AND role='admin'",
    [t, a.subject],
  );
  if (!member) throw new SecurityError(403, "ACCESS_DENIED");
  await c.query(
    "INSERT INTO aulentis.notification_replays(institution_id,delivery_id,actor_subject,session_hash,membership_revision) VALUES($1,$2,$3,$4,$5)",
    [t, id, a.subject, binding, member.revision],
  );
  return one(
    c,
    "UPDATE aulentis.notification_deliveries SET state='queued',attempts=0,replay_count=1,error_code=NULL,available_at=clock_timestamp() WHERE institution_id=$1 AND delivery_id=$2 RETURNING " +
      metadata,
    [t, id],
  );
}
