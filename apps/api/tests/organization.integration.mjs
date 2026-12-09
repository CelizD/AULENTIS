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
const campusB = "00000000-0000-4000-8000-000000000021";
const existingCampus = "00000000-0000-4000-8000-000000000011";

test("AT-F04.02: HTTP + PostgreSQL organization integrity, authorization, races and history", async () => {
  const pool = createPool(process.env.TEST_RUNTIME_URL),
    admin = createPool(process.env.TEST_DATABASE_URL);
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
  try {
    const login = (tenant, subject, mfa) =>
      store.login(tenant, { subject, mfa, sid: randomUUID() });
    const cookie = await login(A, "admin-synthetic-a", true);
    const other = await login(B, "admin-synthetic-b", true);
    const low = await login(A, "admin-synthetic-a", false);
    const restricted = await login(A, "auditor-synthetic-a", true);
    const http = async (path, session, body) =>
      fetch(origin + path, {
        method: body ? "POST" : "GET",
        headers: {
          cookie: "aul-session=" + session,
          ...(body ? { origin, "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    const mutate = (kind, data, session = cookie) =>
      http("/api/v1/organization/" + kind, session, data);
    const create = (name, extra = {}) => ({
      id: randomUUID(),
      name,
      active: true,
      ...extra,
    });
    const campus = create("Campus F04 <script>"),
      building = create("Edificio", { campus_id: campus.id });
    const root = create("Raíz", {
      campus_id: campus.id,
      building_id: building.id,
    });
    const child = create("Hijo", { campus_id: campus.id, parent_id: root.id });
    const position = create("Puesto", { department_id: child.id });
    assert.equal((await mutate("campuses", campus, low)).status, 403);
    assert.equal((await mutate("campuses", campus, restricted)).status, 403);
    assert.equal((await http("/api/v1/organization", restricted)).status, 403);
    assert.equal(
      (await mutate("campuses", { ...campus, institution_id: B })).status,
      400,
    );
    const created = await mutate("campuses", campus);
    assert.equal(created.status, 200);
    assert.deepEqual(
      await (await mutate("campuses", campus)).json(),
      await created.json(),
    );
    assert.equal(
      (await mutate("buildings", { ...building, campus_id: campusB })).status,
      404,
    );
    assert.equal((await mutate("buildings", building)).status, 200);
    assert.equal((await mutate("departments", root)).status, 200);
    assert.equal((await mutate("departments", child)).status, 200);
    assert.equal((await mutate("positions", position)).status, 200);
    assert.equal(
      (
        await mutate("departments", {
          ...root,
          parent_id: child.id,
          revision: 1,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await mutate("departments", {
          ...child,
          campus_id: existingCampus,
          revision: 1,
        })
      ).status,
      409,
    );
    assert.equal(
      (await mutate("campuses", { ...campus, revision: 1, active: false }))
        .status,
      409,
    );
    assert.equal(
      (await mutate("buildings", { ...building, revision: 1, active: false }))
        .status,
      409,
    );
    assert.equal(
      (await mutate("departments", { ...child, revision: 1, active: false }))
        .status,
      409,
    );
    assert.equal(
      (await mutate("departments", { ...root, revision: 1, active: false }))
        .status,
      409,
    );
    assert.equal(
      (
        await mutate("campuses", {
          id: existingCampus,
          name: "Campus",
          revision: 1,
          active: false,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await mutate(
          "positions",
          { ...position, revision: 1, active: false },
          other,
        )
      ).status,
      404,
    );
    const tree = await http("/api/v1/organization", cookie);
    assert.equal(tree.status, 200);
    assert.equal(tree.headers.get("cache-control"), "no-store");
    assert.ok((await tree.json()).positions.some((p) => p.id === position.id));
    assert.ok(
      !(await (await http("/api/v1/organization", other)).json()).campuses.some(
        (c) => c.id === campus.id,
      ),
    );
    const html = await (await http("/auth/organization", cookie)).text();
    assert.match(html, /Campus F04 &lt;script&gt;/);
    assert.doesNotMatch(html, /<script>/);
    const changes = await Promise.all([
      mutate("positions", { ...position, name: "Nuevo A", revision: 1 }),
      mutate("positions", { ...position, name: "Nuevo B", revision: 1 }),
    ]);
    assert.deepEqual(changes.map((r) => r.status).sort(), [200, 409]);
    assert.equal(
      (await mutate("positions", { ...position, revision: 2, active: false }))
        .status,
      200,
    );
    assert.equal(
      (await mutate("departments", { ...child, revision: 1, active: false }))
        .status,
      200,
    );
    assert.equal(
      (await mutate("departments", { ...root, revision: 1, active: false }))
        .status,
      200,
    );
    assert.equal(
      (await mutate("buildings", { ...building, revision: 1, active: false }))
        .status,
      200,
    );
    assert.equal(
      (await mutate("campuses", { ...campus, revision: 1, active: false }))
        .status,
      200,
    );
    assert.equal(
      (await mutate("positions", { ...position, revision: 3, active: true }))
        .status,
      409,
    );
    assert.equal(
      (await mutate("campuses", { ...campus, revision: 2, active: true }))
        .status,
      200,
    );
    assert.equal(
      (await mutate("buildings", { ...building, revision: 2, active: true }))
        .status,
      200,
    );
    assert.equal(
      (await mutate("departments", { ...root, revision: 2, active: true }))
        .status,
      200,
    );
    assert.equal(
      (await mutate("departments", { ...child, revision: 2, active: true }))
        .status,
      200,
    );
    assert.equal(
      (await mutate("positions", { ...position, revision: 3, active: true }))
        .status,
      200,
    );
    const history = await admin.query(
      "SELECT action,revision FROM aulentis.organization_events WHERE institution_id=$1 AND target_id=$2 ORDER BY revision",
      [A, position.id],
    );
    assert.deepEqual(history.rows, [
      { action: "created", revision: 1 },
      { action: "updated", revision: 2 },
      { action: "deactivated", revision: 3 },
      { action: "reactivated", revision: 4 },
    ]);
    const conn = await pool.connect();
    try {
      await conn.query("BEGIN");
      await conn.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      await assert.rejects(
        conn.query("DELETE FROM aulentis.positions WHERE id=$1", [position.id]),
        { code: "42501" },
      );
      await conn.query("ROLLBACK");
      assert.equal(
        (await conn.query("SELECT * FROM aulentis.positions")).rowCount,
        0,
      );
    } finally {
      conn.release();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await Promise.all([pool.end(), admin.end()]);
  }
});
