import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApi } from "../index.mjs";
import { securityHandler } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import { createSecurityStore } from "@aulentis/database/security/store.mjs";
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
const campus = "00000000-0000-4000-8000-000000000011",
  department = "00000000-0000-4000-8000-000000000031",
  foreignCampus = "00000000-0000-4000-8000-000000000021",
  foreignDepartment = "00000000-0000-4000-8000-000000000032";

test("AT-F04.03 membership authority, scoped resources, revocation and last admin", async () => {
  const pool = createPool(process.env.TEST_RUNTIME_URL),
    db = createPool(process.env.TEST_DATABASE_URL);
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
  const identity = (subject, mfa = true) => ({
    subject,
    mfa,
    sid: randomUUID(),
  });
  const login = (tenant, subject, mfa = true) =>
    store.login(tenant, identity(subject, mfa));
  const http = (path, session, body) =>
    fetch(origin + path, {
      method: body ? "POST" : "GET",
      headers: {
        cookie: "aul-session=" + session,
        ...(body ? { origin, "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  const manage = (session, action, subject, revision, extra = {}) =>
    http("/api/v1/memberships/manage", session, {
      action,
      subject,
      revision,
      ...extra,
    });
  try {
    let admin = await login(A, "admin-synthetic-a");
    const weak = await login(A, "admin-synthetic-a", false);
    const auditor = await login(A, "auditor-synthetic-a");
    const other = await login(B, "admin-synthetic-b");
    const subject = "fixture-member-<script>";
    assert.equal(
      (
        await http("/api/v1/invitations", admin, {
          subject,
          role: "reviewer",
          institution_id: B,
        })
      ).status,
      400,
    );
    assert.equal(
      (await http("/api/v1/invitations", admin, { subject, role: "admin" }))
        .status,
      400,
    );
    const invitation = await http("/api/v1/invitations", admin, {
      subject,
      role: "reviewer",
    });
    assert.equal(invitation.status, 201);
    const { token } = await invitation.json();
    await assert.rejects(store.login(B, identity(subject), token), {
      status: 403,
    });
    let member = await store.login(A, identity(subject), token);
    assert.equal((await http("/api/v1/memberships/details", weak)).status, 403);
    assert.equal(
      (await http("/api/v1/memberships/details", auditor)).status,
      403,
    );
    assert.equal(
      (await manage(other, "grant", subject, 1, { campus_id: foreignCampus }))
        .status,
      404,
    );
    assert.equal(
      (await manage(weak, "grant", subject, 1, { campus_id: campus })).status,
      403,
    );
    assert.equal(
      (await manage(admin, "grant", subject, 1, { campus_id: foreignCampus }))
        .status,
      404,
    );
    assert.equal(
      (
        await manage(admin, "grant", subject, 1, {
          campus_id: campus,
          department_id: foreignDepartment,
        })
      ).status,
      404,
    );
    assert.equal(
      (await http("/api/v1/departments/" + department, member)).status,
      404,
    );
    assert.equal(
      (
        await manage(admin, "grant", subject, 1, {
          campus_id: campus,
          department_id: department,
        })
      ).status,
      200,
    );
    await assert.rejects(store.me(member), { status: 401 });
    member = await login(A, subject);
    assert.equal(
      (await http("/api/v1/departments/" + department, member)).status,
      200,
    );
    assert.equal(
      (await http("/api/v1/departments/" + foreignDepartment, member)).status,
      404,
    );
    assert.equal(
      (await http("/api/v1/campuses/" + campus, member)).status,
      404,
    );
    assert.equal(
      (await manage(admin, "grant", subject, 1, { campus_id: campus })).status,
      409,
    );
    assert.equal(
      (
        await manage(admin, "grant", subject, 2, {
          campus_id: campus,
          department_id: department,
        })
      ).status,
      409,
    );
    const page = await http("/auth/memberships", admin);
    assert.equal(page.status, 200);
    const markup = await page.text();
    assert.match(markup, /fixture-member-&lt;script&gt;/);
    assert.doesNotMatch(markup, /<script>/);
    assert.equal((await manage(admin, "suspend", subject, 2)).status, 200);
    await assert.rejects(store.me(member), { status: 401 });
    await assert.rejects(login(A, subject), { status: 403 });
    assert.equal((await manage(admin, "reactivate", subject, 3)).status, 200);
    member = await login(A, subject);
    assert.equal(
      (await http("/api/v1/departments/" + department, member)).status,
      404,
    );
    assert.equal(
      (await manage(admin, "grant", subject, 4, { campus_id: campus })).status,
      200,
    );
    member = await login(A, subject);
    assert.equal(
      (await http("/api/v1/campuses/" + campus, member)).status,
      200,
    );
    assert.equal(
      (await manage(admin, "revoke", subject, 5, { campus_id: campus })).status,
      200,
    );
    assert.equal(
      (await manage(admin, "role", subject, 6, { role: "admin" })).status,
      200,
    );
    await assert.rejects(store.me(member), { status: 401 });
    let replacement = await login(A, subject);
    assert.equal(
      (await manage(admin, "suspend", "admin-synthetic-a", 1)).status,
      403,
    );
    // Concurrent attempts to suspend each other: one administrator remains, the other session is revoked.
    const results = await Promise.all([
      manage(admin, "suspend", subject, 7),
      manage(replacement, "suspend", "admin-synthetic-a", 1),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 401]);
    const survivors = (
      await db.query(
        "SELECT subject,revision FROM aulentis.memberships WHERE institution_id=$1 AND role='admin' AND active",
        [A],
      )
    ).rows;
    assert.equal(survivors.length, 1);
    const survivor = survivors[0];
    await assert.rejects(
      db.query(
        "UPDATE aulentis.memberships SET active=false WHERE institution_id=$1 AND subject=$2",
        [A, survivor.subject],
      ),
      { code: "23514" },
    );
    const remaining = await login(A, survivor.subject),
      suspended = survivor.subject === subject ? "admin-synthetic-a" : subject;
    const revision = (
      await db.query(
        "SELECT revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2",
        [A, suspended],
      )
    ).rows[0].revision;
    assert.equal(
      (await manage(remaining, "reactivate", suspended, revision)).status,
      200,
    );
    const history = (
      await db.query(
        "SELECT action FROM aulentis.membership_events WHERE institution_id=$1 AND target_subject=$2 ORDER BY at,id",
        [A, subject],
      )
    ).rows.map((r) => r.action);
    for (const action of ["grant", "revoke", "role", "suspend", "reactivate"])
      assert.ok(history.includes(action));
    // Restore original fixture administrator for subsequent genuine Keycloak regression; no fixture memberships deleted.
    admin = await login(A, "admin-synthetic-a");
    const replacementRevision = (
      await db.query(
        "SELECT revision FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2",
        [A, subject],
      )
    ).rows[0].revision;
    assert.equal(
      (
        await manage(admin, "role", subject, replacementRevision, {
          role: "reviewer",
        })
      ).status,
      200,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await Promise.all([pool.end(), db.end()]);
  }
});
