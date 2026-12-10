import { authorize, SecurityError } from "./store.mjs";

export async function institutionalAudit(c, actor, cursor) {
  authorize(actor, "audit.read", true);
  let before = null;
  if (cursor !== null && cursor !== undefined) {
    try {
      if (typeof cursor !== "string" || cursor.length > 512) throw new Error();
      before = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
      if (
        !Array.isArray(before) ||
        before.length !== 3 ||
        typeof before[0] !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(before[0]) ||
        !Number.isFinite(Date.parse(before[0])) ||
        new Date(before[0]).toISOString().slice(0, 23) !==
          before[0].slice(0, 23) ||
        before[0].startsWith("0000") ||
        ![
          "onboarding",
          "organization",
          "membership",
          "settings",
          "security",
        ].includes(before[1]) ||
        typeof before[2] !== "string" ||
        !/^[a-f0-9-]{1,36}$/i.test(before[2])
      )
        throw new Error();
    } catch {
      throw new SecurityError(400, "INVALID_CURSOR");
    }
  }
  const rows = (
    await c.query(
      `WITH events AS (
        SELECT at,'onboarding' AS source,institution_id::text AS event_id,NULL::text AS actor_subject,'created' AS action,campus_id::text AS target, NULL::integer AS revision
          FROM aulentis.onboarding_events WHERE institution_id=$1
        UNION ALL SELECT at,'organization',id::text,actor_subject,kind||'.'||action,target_id::text,revision
          FROM aulentis.organization_events WHERE institution_id=$1
        UNION ALL SELECT at,'membership',id::text,actor_subject,action,target_subject,revision
          FROM aulentis.membership_events WHERE institution_id=$1
        UNION ALL SELECT created_at,'settings',version::text,actor_subject,'version.created',NULL,version
          FROM aulentis.institution_settings WHERE institution_id=$1
        UNION ALL SELECT at,'security',id::text,actor_subject,action,NULL,NULL
          FROM aulentis.security_events WHERE institution_id=$1
      )
      SELECT to_char(at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at,
        source,event_id,actor_subject,action,target,revision
      FROM events WHERE $2::timestamptz IS NULL OR (at,source,event_id)<($2::timestamptz,$3::text,$4::text)
      ORDER BY events.at DESC,source DESC,event_id DESC LIMIT 101`,
      [actor.institutionId, ...(before ?? [null, null, null])],
    )
  ).rows;
  const more = rows.length > 100;
  const items = rows.slice(0, 100);
  const last = items.at(-1);
  return {
    items,
    next_cursor: more
      ? Buffer.from(
          JSON.stringify([last.at, last.source, last.event_id]),
        ).toString("base64url")
      : null,
  };
}
