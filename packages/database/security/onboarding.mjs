import { createHash } from "node:crypto";
import { validTenant } from "./store.mjs";

/** Dedicated operator connection, never the API runtime connection or a public route. */
export async function provisionInstitution(pool, input) {
  const {
    requestId,
    slug,
    name,
    campus,
    subject,
    invitation,
    locale,
    timezone,
    currency,
  } = input;
  if (
    !validTenant(requestId) ||
    typeof invitation !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(invitation)
  )
    throw new Error("Invalid onboarding request");
  const hash = createHash("sha256").update(invitation).digest("hex");
  const result = await pool.query(
    "SELECT * FROM aulentis.provision_institution($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [requestId, slug, name, campus, subject, hash, locale, timezone, currency],
  );
  return result.rows[0];
}
