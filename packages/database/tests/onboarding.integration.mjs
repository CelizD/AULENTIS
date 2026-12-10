import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPool } from "../security/pool.mjs";
import { provisionInstitution } from "../security/onboarding.mjs";
import { createSecurityStore, secret } from "../security/store.mjs";

test("AT-F04.01: onboarding transaction, replay, permissions and verified initial admin", async () => {
  const pool = createPool(process.env.TEST_ONBOARDING_URL);
  const runtime = createPool(process.env.TEST_RUNTIME_URL);
  const admin = createPool(process.env.TEST_DATABASE_URL);
  try {
    const input = {
      requestId: randomUUID(),
      slug: "synthetic-onboarding",
      name: "Synthetic onboarding",
      campus: "Campus inicial",
      subject: "synthetic-initial-admin",
      invitation: secret(),
      locale: "es-MX",
      timezone: "America/Tijuana",
      currency: "MXN",
    };
    const [a, b] = await Promise.all([
      provisionInstitution(pool, input),
      provisionInstitution(pool, input),
    ]);
    assert.deepEqual(a, b);
    await assert.rejects(
      provisionInstitution(pool, { ...input, name: "Different" }),
      { code: "23505" },
    );
    await assert.rejects(
      provisionInstitution(runtime, { ...input, requestId: randomUUID() }),
      { code: "42501" },
    );
    await assert.rejects(pool.query("SELECT * FROM aulentis.institutions"), {
      code: "42501",
    });
    const broken = {
      ...input,
      requestId: randomUUID(),
      slug: "synthetic-fault",
    };
    // Force a real intermediate write failure after institution/campus/membership creation.
    await admin.query(
      "ALTER TABLE aulentis.institution_settings ADD CONSTRAINT synthetic_fault CHECK(currency <> 'USD')",
    );
    try {
      await assert.rejects(
        provisionInstitution(pool, { ...broken, currency: "USD" }),
        { code: "23514" },
      );
      assert.equal(
        (
          await admin.query(
            "SELECT id FROM aulentis.institutions WHERE slug=$1",
            [broken.slug],
          )
        ).rowCount,
        0,
      );
    } finally {
      await admin.query(
        "ALTER TABLE aulentis.institution_settings DROP CONSTRAINT synthetic_fault",
      );
    }
    const store = createSecurityStore(runtime);
    const identity = { subject: input.subject, sid: "fixture-init", mfa: true };
    await assert.rejects(store.login(a.institution_id, identity), {
      status: 403,
    });
    await assert.rejects(
      store.login(
        a.institution_id,
        { ...identity, mfa: false },
        input.invitation,
      ),
      { status: 403 },
    );
    await assert.rejects(
      store.login(
        a.institution_id,
        { ...identity, subject: "wrong" },
        input.invitation,
      ),
      { status: 403 },
    );
    const session = await store.login(
      a.institution_id,
      identity,
      input.invitation,
    );
    assert.equal((await store.me(session)).role, "admin");
    await assert.rejects(
      store.login(a.institution_id, identity, input.invitation),
      { status: 403 },
    );
    const settings = await admin.query(
      "SELECT version,timezone,currency FROM aulentis.institution_settings WHERE institution_id=$1",
      [a.institution_id],
    );
    assert.deepEqual(settings.rows, [
      { version: 1, timezone: "America/Tijuana", currency: "MXN" },
    ]);
  } finally {
    await Promise.all([pool.end(), runtime.end(), admin.end()]);
  }
});
