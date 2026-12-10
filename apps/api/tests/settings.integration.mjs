import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApi } from "../index.mjs";
import { securityHandler } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import { createSecurityStore } from "@aulentis/database/security/store.mjs";

const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";

test("AT-F04.04 settings history, safe branding, locale and tenant isolation", async () => {
  const pool = createPool(process.env.TEST_RUNTIME_URL);
  const db = createPool(process.env.TEST_DATABASE_URL);
  const store = createSecurityStore(pool);
  let handler;
  const server = createApi({
    security: (...args) => handler(...args),
    logger: () => {},
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  handler = securityHandler(
    {
      issuer: "http://127.0.0.1:39032/realms/aulentis-test",
      origin,
      clientId: "aulentis-test",
      synthetic: true,
    },
    store,
  );
  const login = (tenant, subject, mfa = true) =>
    store.login(tenant, { subject, mfa, sid: randomUUID() });
  const http = (path, session, input) =>
    fetch(origin + path, {
      method: input ? "POST" : "GET",
      headers: {
        cookie: "aul-session=" + session,
        ...(input ? { origin, "content-type": "application/json" } : {}),
      },
      body: input ? JSON.stringify(input) : undefined,
    });
  const path = "/api/v1/settings";
  try {
    const admin = await login(A, "admin-synthetic-a");
    const weak = await login(A, "admin-synthetic-a", false);
    const auditor = await login(A, "auditor-synthetic-a");
    const other = await login(B, "admin-synthetic-b");
    const initial = await (await http(path, admin)).json();
    const foreign = await (await http(path, other)).json();
    const input = {
      version: initial.version,
      locale: "en-US",
      timezone: "America/Tijuana",
      currency: "USD",
      brand_name: 'Fictional & "University"',
      primary_color: "#123456",
      secondary_color: "#987654",
      campus_label: "Campus",
      department_label: "Faculty",
      week_start: 7,
      holidays: ["2026-12-25", "2026-01-01"],
    };
    assert.equal((await http(path, weak, input)).status, 403);
    assert.equal((await http(path, auditor, input)).status, 403);
    for (const extra of [
      { institution_id: B },
      { currency: "EUR" },
      { timezone: "Invalid/Zone" },
      { locale: "xx" },
      { brand_name: "<script>alert(1)</script>" },
      { primary_color: "url(javascript:alert(1))" },
      { holidays: ["2026-02-30"] },
      { holidays: ["2026-01-01", "2026-01-01"] },
      { week_start: 0 },
    ])
      assert.equal(
        (await http(path, admin, { ...input, ...extra })).status,
        400,
      );
    const results = await Promise.all([
      http(path, admin, input),
      http(path, admin, input),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const first = await results.find((r) => r.status === 200).json();
    assert.equal(first.version, initial.version + 1);
    assert.deepEqual(first.holidays, ["2026-01-01", "2026-12-25"]);
    const markup = await (await http("/auth/settings", admin)).text();
    assert.match(markup, /Fictional &amp; &quot;University&quot;/);
    assert.match(markup, /Institutional navigation/);
    assert.doesNotMatch(markup, /<script>/);
    const next = await http(path, admin, {
      ...input,
      version: first.version,
      timezone: "UTC",
      currency: "MXN",
    });
    assert.equal(next.status, 200);
    const history = await (await http(path + "/history", auditor)).json();
    assert.equal(history[0].version, first.version + 1);
    assert.equal(history[1].created_at, first.created_at);
    assert.equal(history[1].timezone, "America/Tijuana");
    assert.equal(history[1].currency, "USD");
    assert.equal(history[1].actor_subject, "admin-synthetic-a");
    assert.deepEqual(await (await http(path, other)).json(), foreign);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.institution_id',$1,true)", [
        A,
      ]);
      assert.equal(
        (
          await client.query(
            "SELECT 1 FROM aulentis.institution_settings WHERE institution_id=$1",
            [B],
          )
        ).rowCount,
        0,
      );
      await assert.rejects(
        client.query(
          "UPDATE aulentis.institution_settings SET currency='USD' WHERE institution_id=$1",
          [A],
        ),
        { code: "42501" },
      );
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM aulentis.institution_settings WHERE institution_id=$1",
          [A],
        )
      ).rows[0].n,
      first.version + 1,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
    await db.end();
  }
});
