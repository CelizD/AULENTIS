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

test("AT-F04.06 audit, tenant isolation, negative permissions and concurrent revisions", async () => {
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
  const path = "/api/v1/audit";
  try {
    const admin = await login(A, "admin-synthetic-a");
    const auditor = await login(A, "auditor-synthetic-a");
    const weak = await login(A, "admin-synthetic-a", false);
    const foreign = await login(B, "admin-synthetic-b");
    const id = randomUUID();
    const target = "/api/v1/organization/campuses";
    const create = { id, name: "Audit fixture", active: true };
    assert.equal((await http(target, admin, create)).status, 200);
    const results = await Promise.all([
      http(target, admin, { ...create, revision: 1, active: false }),
      http(target, admin, { ...create, revision: 1, active: false }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(
      (await http(target, admin, { ...create, revision: 2, active: true }))
        .status,
      200,
    );
    assert.equal(
      (await http(target, admin, { ...create, revision: 3, name: "" })).status,
      400,
    );
    assert.equal(
      (await http(target, auditor, { ...create, revision: 3, active: false }))
        .status,
      403,
    );
    assert.equal(
      (await http(target, foreign, { ...create, revision: 3, active: false }))
        .status,
      404,
    );
    assert.equal((await http(path, weak)).status, 403);
    assert.equal((await http(path, "invalid")).status, 401);
    // Insert synthetic login events to force pagination, without leaking credential material.
    await db.query(
      "INSERT INTO aulentis.security_events(institution_id,actor_subject,action) SELECT $1,'admin-synthetic-a','login' FROM generate_series(1,105)",
      [A],
    );
    const first = await http(path, auditor);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("cache-control"), "no-store");
    let page = await first.json(),
      all = [...page.items];
    assert.equal(page.items.length, 100);
    assert.ok(page.next_cursor);
    while (page.next_cursor) {
      page = await (
        await http(
          path + "?cursor=" + encodeURIComponent(page.next_cursor),
          auditor,
        )
      ).json();
      all.push(...page.items);
      assert.ok(all.length < 1000);
    }
    assert.equal(
      new Set(all.map((e) => e.source + ":" + e.event_id)).size,
      all.length,
    );
    const history = all
      .filter((e) => e.target === id)
      .map((e) => [e.action, e.revision])
      .reverse();
    assert.deepEqual(history, [
      ["campuses.created", 1],
      ["campuses.deactivated", 2],
      ["campuses.reactivated", 3],
    ]);
    for (const action of ["operation.invalid", "operation.conflict", "denied"])
      assert.ok(all.some((e) => e.action === action));
    for (const source of ["organization", "membership", "settings", "security"])
      assert.ok(all.some((e) => e.source === source));
    assert.ok(
      !(await (await http(path, foreign)).json()).items.some(
        (e) => e.target === id,
      ),
    );
    assert.equal((await http(path + "?cursor=invalid", admin)).status, 400);
    const receipts = await db.query(
      "SELECT institution_id FROM aulentis.onboarding_events",
    );
    assert.ok(receipts.rowCount > 0);
    const conn = await pool.connect();
    try {
      await conn.query("BEGIN");
      await conn.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      for (const table of [
        "onboarding_events",
        "organization_events",
        "membership_events",
        "security_events",
        "institution_settings",
      ]) {
        assert.equal(
          (
            await conn.query(
              "SELECT 1 FROM aulentis." + table + " WHERE institution_id=$1",
              [B],
            )
          ).rowCount,
          0,
        );
        await conn.query("SAVEPOINT immutable");
        await assert.rejects(conn.query("DELETE FROM aulentis." + table), {
          code: "42501",
        });
        await conn.query("ROLLBACK TO SAVEPOINT immutable");
      }
      await conn.query("ROLLBACK");
    } finally {
      conn.release();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
    await db.end();
  }
});
