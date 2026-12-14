import test from "node:test";
import assert from "node:assert/strict";
import { migrate } from "../../../packages/database/migrate.mjs";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApi } from "../index.mjs";
import { securityHandler } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import {
  createSecurityStore,
  hash,
} from "@aulentis/database/security/store.mjs";
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
test("AT-F10.02: populated preferences survive additive 029→030 upgrade; rerun no-op", async () => {
  const db = createPool(process.env.TEST_DATABASE_URL);
  const snapshot = async () =>
    (
      await db.query(
        "SELECT count(*)::int AS n, md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY to_jsonb(t)::text),'')) AS digest FROM aulentis.notification_preferences t",
      )
    ).rows[0];
  try {
    const before = await snapshot();
    const applied = await migrate(process.env.TEST_DATABASE_URL, {
      through: 30,
    });
    if (process.env.TEST_F10_UPGRADE === "1") {
      assert.ok(before.n > 0);
      assert.deepEqual(
        applied.map((a) => a.name),
        ["030_notification_templates.sql"],
      );
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int AS n FROM aulentis.notification_templates",
          )
        ).rows[0].n,
        0,
      );
    }
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(
      await migrate(process.env.TEST_DATABASE_URL, { through: 30 }),
      [],
    );
  } finally {
    await db.end();
  }
});
test("AT-F10.02: localized templates, editor, history, MFA, CAS, RLS, SQL guard and no delivery", async () => {
  const pool = createPool(process.env.TEST_RUNTIME_URL),
    store = createSecurityStore(pool);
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
  let requestCount = 0;
  const call = (token, path, data, extra = {}) => {
    assert.ok(++requestCount <= 60);
    const form = data instanceof URLSearchParams;
    return fetch(origin + path, {
      method: data === undefined ? "GET" : "POST",
      headers: {
        cookie: "aul-session=" + token,
        origin,
        "content-type": form
          ? "application/x-www-form-urlencoded"
          : "application/json",
        "x-context-binding": hash(token),
        ...extra,
      },
      body: data === undefined ? undefined : form ? data : JSON.stringify(data),
      redirect: "manual",
    });
  };
  const status = async (res, expected) => {
    assert.equal(res.status, expected, await res.clone().text());
    return res;
  };
  const ok = async (res) => (await status(res, 200)).json();
  const root = "/api/v1/notification-templates",
    ui = "/auth/notification-templates",
    event = "workflow.task_pending",
    scope = { event, channel: "email", locale: "es-MX" };
  const suffix = (n) => "/" + [event, "email", "es-MX", n].join("/");
  const candidate = {
    ...scope,
    subject: "Aviso {{event_label}}",
    body: 'A & B "Q"\n{{task_kind}}',
  };
  try {
    const admin = await login(B, "admin-synthetic-b"),
      other = await login(A, "admin-synthetic-a"),
      weak = await login(B, "admin-synthetic-b", false);
    const subject = "template-reviewer-" + randomUUID();
    const invite = await store.invite(admin, subject, "reviewer");
    const reviewer = await store.login(
      B,
      { subject, mfa: true, sid: randomUUID() },
      invite.token,
    );
    const initial = await ok(await call(admin, root));
    assert.equal(initial.templates.length, 12);
    assert.ok(initial.templates.every((t) => t.revision === 0));
    const base = await ok(await call(admin, root + suffix(0)));
    assert.deepEqual(base.variables, ["event_label", "task_kind"]);
    assert.equal(
      (
        await ok(
          await call(admin, root + "/preview", {
            ...candidate,
            scenario: "approval",
          }),
        )
      ).html,
      "<p>A &amp; B &quot;Q&quot;<br>aprobación</p>",
    );
    const en = await ok(
      await call(admin, root + "/preview", {
        ...candidate,
        locale: "en-US",
        scenario: "approval",
      }),
    );
    assert.equal(en.text, 'A & B "Q"\napproval');
    assert.equal(en.effectsApplied, false);
    for (const data of [
      { ...candidate, body: "{{recipient}}", scenario: "task" },
      { ...candidate, body: "<img src=x>", scenario: "task" },
      { ...candidate, subject: "X\r\nBcc: y", scenario: "task" },
      { ...candidate, body: "https://bad.invalid", scenario: "task" },
      { ...candidate, scenario: "completed" },
      { ...candidate, scenario: "task", values: { task_kind: "untrusted" } },
      { ...candidate, scenario: "task", locale: "es" },
      { ...candidate, event: [event], scenario: "task" },
    ])
      await status(await call(admin, root + "/preview", data), 400);
    await status(
      await call(admin, root, {
        ...candidate,
        body: "{{run_status}}",
        expectedRevision: 0,
      }),
      400,
    );
    await status(await call(reviewer, root), 403);
    await status(await call(weak, root), 403);
    await status(
      await call(reviewer, root + "/preview", {
        ...candidate,
        scenario: "task",
      }),
      403,
    );
    await status(
      await call(weak, root, { ...candidate, expectedRevision: 0 }),
      403,
    );
    await status(
      await call(
        admin,
        root,
        { ...candidate, expectedRevision: 0 },
        { "x-context-binding": "bad" },
      ),
      409,
    );
    await status(
      await call(
        admin,
        root,
        { ...candidate, expectedRevision: 0 },
        { origin: "https://other.invalid" },
      ),
      403,
    );
    await status(await call(admin, root + suffix(1)), 404);
    const index = await (await status(await call(admin, ui), 200)).text();
    assert.match(index, /Plantillas de notificaciones/);
    const editor = await (
      await status(await call(admin, ui + suffix(0)), 200)
    ).text();
    assert.match(editor, /name="body"/);
    const form = (operation, revision, body = candidate.body) =>
      new URLSearchParams({
        ...candidate,
        body,
        context_binding: hash(admin),
        expectedRevision: String(revision),
        scenario: "approval",
        operation,
      });
    const preview = await (
      await status(await call(admin, ui, form("preview", 0)), 200)
    ).text();
    assert.match(preview, /A &amp; B &quot;Q&quot;<br>aprobación/);
    assert.match(preview, /Sin entrega ni cambios guardados/);
    assert.deepEqual(await ok(await call(admin, root)), initial);
    const saves = await Promise.all([
      call(admin, root, { ...candidate, expectedRevision: 0 }),
      call(admin, root, { ...candidate, expectedRevision: 0 }),
    ]);
    assert.deepEqual(saves.map((r) => r.status).sort(), [200, 409]);
    const saved = await saves.find((r) => r.status === 200).json();
    assert.equal(saved.revision, 1);
    const two = await status(
      await call(admin, ui, form("save", 1, "Nueva versión {{task_kind}}")),
      303,
    );
    assert.equal(two.headers.get("location"), ui + suffix(2));
    assert.equal(
      (await ok(await call(admin, root + suffix(2)))).body,
      "Nueva versión {{task_kind}}",
    );
    assert.equal(
      (await ok(await call(admin, root + suffix(1)))).body,
      candidate.body,
    );
    assert.equal(
      (await ok(await call(admin, root + suffix(0)))).body,
      base.body,
    );
    const history = await (
      await status(await call(admin, ui + suffix(1)), 200)
    ).text();
    assert.match(history, /histórica, solo lectura/);
    assert.doesNotMatch(history, /name="operation"/);
    const current = (await ok(await call(admin, root))).templates;
    assert.equal(current.filter((t) => t.revision !== 0).length, 1);
    assert.equal(current.find((t) => t.revision !== 0).revision, 2);
    assert.ok(
      (await ok(await call(other, root))).templates.every(
        (t) => t.revision === 0,
      ),
    );
    await status(await call(other, root + suffix(1)), 404);
    const raw = await pool.connect();
    try {
      const tenant = async (t) => {
        await raw.query("BEGIN");
        await raw.query("SELECT set_config('app.institution_id',$1,true)", [t]);
      };
      const insert = (actor, token, body, rev = 3) =>
        raw.query(
          "INSERT INTO aulentis.notification_templates(institution_id,event_type,channel,locale,revision,subject,body,actor_subject,membership_revision,session_hash) SELECT $1,$2,'email','es-MX',$3,'Subject',$4,subject,revision,$5 FROM aulentis.memberships WHERE subject=$6",
          [B, event, rev, body, hash(token.split(".")[1]), actor],
        );
      await tenant(B);
      await assert.rejects(insert(subject, reviewer, "Text"), {
        code: "23514",
      });
      await raw.query("ROLLBACK");
      await tenant(B);
      await assert.rejects(insert("admin-synthetic-b", admin, "{{unknown}}"), {
        code: "23514",
      });
      await raw.query("ROLLBACK");
      await tenant(B);
      await assert.rejects(
        insert("admin-synthetic-b", admin, "{{task_{{event_label}}kind}}"),
        {
          code: "23514",
        },
      );
      await raw.query("ROLLBACK");
      await tenant(B);
      await assert.rejects(insert("admin-synthetic-b", weak, "Text"), {
        code: "23514",
      });
      await raw.query("ROLLBACK");
      await tenant(B);
      await assert.rejects(insert("admin-synthetic-b", admin, "Text", 4), {
        code: "23514",
      });
      await raw.query("ROLLBACK");
      await tenant(B);
      await assert.rejects(
        raw.query(
          "UPDATE aulentis.notification_templates SET body='rewritten'",
        ),
        { code: "42501" },
      );
      await raw.query("ROLLBACK");
      await tenant(B);
      await assert.rejects(
        raw.query("DELETE FROM aulentis.notification_templates"),
        { code: "42501" },
      );
      await raw.query("ROLLBACK");
      await tenant(A);
      assert.equal(
        (
          await raw.query(
            "SELECT count(*)::int AS n FROM aulentis.notification_templates",
          )
        ).rows[0].n,
        0,
      );
      await raw.query("ROLLBACK");
    } finally {
      raw.release();
    }
    // Non-sandbox requires HTTPS configuration, even though no provider is contacted.
    const productionOrigin = "https://portal.example.invalid";
    handler = securityHandler(
      {
        issuer: "https://idp.example.invalid/realms/aulentis-test",
        origin: productionOrigin,
        clientId: "aulentis-test",
        synthetic: false,
      },
      store,
    );
    await status(
      await call(admin, root, undefined, { origin: productionOrigin }),
      404,
    );
    await status(
      await call(
        admin,
        root,
        { ...candidate, expectedRevision: 2 },
        { origin: productionOrigin },
      ),
      404,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
