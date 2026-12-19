import test from "node:test";
import assert from "node:assert/strict";
import { migrate } from "../../../packages/database/migrate.mjs";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { processWorkflowAction } from "@aulentis/database/security/workflow-actions.mjs";
import {
  planNotificationEvent,
  claimNotificationDelivery,
  finishNotificationDelivery,
  processNotificationDelivery,
} from "@aulentis/database/security/notification-outbox.mjs";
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
test("AT-F10.03: additive upgrade with no historic delivery backfill", async () => {
  const db = createPool(process.env.TEST_DATABASE_URL);
  const snapshot = async () =>
    (
      await db.query(
        "SELECT count(*)::int AS n,md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY to_jsonb(t)::text),'')) AS digest FROM aulentis.notification_templates t",
      )
    ).rows[0];
  try {
    const before = await snapshot();
    const applied = await migrate(process.env.TEST_DATABASE_URL, {
      through: 31,
    });
    if (process.env.TEST_F10_UPGRADE === "1") {
      assert.ok(before.n > 0);
      assert.deepEqual(
        applied.map((a) => a.name),
        ["031_notification_outbox.sql"],
      );
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int AS n FROM aulentis.notification_outbox",
          )
        ).rows[0].n,
        0,
      );
    }
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(
      await migrate(process.env.TEST_DATABASE_URL, { through: 31 }),
      [],
    );
  } finally {
    await db.end();
  }
});
test("AT-F10.03: capture, dedup, retry, leases, circuit, replay, suppression and isolation", async () => {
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
    assert.ok(
      ++requestCount <= 60,
      "integral HTTP suite exceeded its real rate-limit budget",
    );
    return fetch(origin + path, {
      method: data === undefined ? "GET" : "POST",
      headers: {
        cookie: "aul-session=" + token,
        origin,
        "content-type": "application/json",
        "x-context-binding": hash(token),
        ...extra,
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: "manual",
    });
  };
  const ok = async (res, status = 200) => {
    assert.equal(res.status, status, await res.clone().text());
    return res.json();
  };
  const reject = async (res, status, code) => {
    assert.equal(res.status, status, await res.clone().text());
    if (code) {
      const json = await res.json();
      assert.equal(json.code ?? json.error, code);
    }
  };
  try {
    const admin = await login(B, "admin-synthetic-b"),
      other = await login(A, "admin-synthetic-a"),
      weak = await login(B, "admin-synthetic-b", false);
    const invite = async (role) => {
      const subject = "notice-" + role + "-" + randomUUID();
      const i = await store.invite(admin, subject, role);
      return {
        subject,
        token: await store.login(
          B,
          { subject, mfa: true, sid: randomUUID() },
          i.token,
        ),
      };
    };
    const owner = await invite("requester"),
      reviewer = await invite("reviewer");
    const entity = randomUUID(),
      workflow = randomUUID(),
      triggerId = randomUUID();
    const studio = "/api/v1/studio/entities/" + entity,
      base = "/api/v1/workflows/" + workflow,
      runs = "/api/v1/flow-runs",
      tasks = "/api/v1/flow-tasks",
      deadlines = "/api/v1/flow-deadlines";
    await ok(
      await call(admin, studio + "/draft", {
        expectedRevision: 0,
        draft: {
          contractVersion: 1,
          entityId: entity,
          name: "Avisos ficticios",
          sections: [
            {
              key: "general",
              label: "General",
              fields: [
                {
                  field: {
                    key: "eligible",
                    label: "Elegible",
                    type: "boolean",
                    required: true,
                  },
                },
              ],
            },
          ],
        },
      }),
    );
    await ok(await call(admin, studio + "/publish", { expectedRevision: 1 }));
    await ok(
      await call(admin, base + "/draft", {
        expectedRevision: 0,
        draft: {
          contractVersion: 1,
          entityId: entity,
          schemaRevision: 2,
          name: "Avisos de aprobación",
          nodes: [
            { id: "inicio", type: "start", label: "Inicio", config: {} },
            {
              id: "revision",
              type: "approval",
              label: "Revisión",
              config: { role: "reviewer", separation: true },
            },
            {
              id: "marca",
              type: "action",
              label: "Marca",
              config: { action: "audit_marker" },
            },
            {
              id: "aviso",
              type: "action",
              label: "Aviso",
              config: { action: "notification_requested" },
            },
            { id: "fin", type: "end", label: "Fin", config: {} },
            { id: "rechazo", type: "end", label: "Rechazo", config: {} },
          ],
          edges: [
            { from: "inicio", to: "revision", route: "next" },
            { from: "revision", to: "marca", route: "approve" },
            { from: "revision", to: "rechazo", route: "reject" },
            { from: "marca", to: "aviso", route: "next" },
            { from: "aviso", to: "fin", route: "next" },
          ],
        },
      }),
      201,
    );
    await ok(
      await call(admin, base + "/publish", { expectedRevision: 1 }),
      201,
    );
    await ok(
      await call(admin, base + "/triggers/" + triggerId + "/register", {
        expectedRevision: 0,
        workflowRevision: 2,
        definition: {
          contractVersion: 1,
          kind: "api_event",
          config: { name: "demo.received" },
        },
      }),
      201,
    );
    const start = async () =>
      ok(
        await call(admin, runs + "/" + randomUUID() + "/start", {
          workflowId: workflow,
          triggerId,
          triggerRevision: 1,
          requesterSubject: owner.subject,
          assignments: { revision: reviewer.subject },
          event: { kind: "api_event", name: "demo.received" },
          values: { eligible: true },
        }),
        201,
      );
    const decide = (run, token, outcome = "approve") =>
      call(token, tasks + "/" + run.task_id + "/decide", {
        decisionId: randomUUID(),
        expectedRevision: run.revision,
        outcome,
      });
    const queue = "/api/v1/notification-deliveries";
    const list = async (token = admin) => ok(await call(token, queue));
    const prefs = "/api/v1/notification-preferences",
      event = "workflow.task_pending";
    await reject(await call(weak, queue), 403);
    await reject(await call(reviewer.token, queue), 403);
    const oneRun = await start();
    assert.equal((await list()).pending, 1);
    assert.equal((await list(other)).pending, 0);
    const plans = await Promise.all([
      planNotificationEvent(pool, B),
      planNotificationEvent(pool, B),
    ]);
    assert.equal(plans.filter(Boolean).length, 1);
    assert.equal(plans.find(Boolean).deliveryCount, 1);
    const jobs = (await list()).items;
    assert.equal(jobs.length, 1);
    const id = jobs[0].delivery_id;
    assert.equal(jobs[0].state, "queued");
    assert.equal(jobs[0].source_id, oneRun.task_id);
    assert.equal(Object.hasOwn(jobs[0], "subject"), false);
    assert.equal(Object.hasOwn(jobs[0], "lease_token"), false);
    const claims = await Promise.all([
      claimNotificationDelivery(pool, B, { leaseMs: 1000 }),
      claimNotificationDelivery(pool, B, { leaseMs: 1000 }),
    ]);
    assert.equal(claims.filter(Boolean).length, 1);
    const lease = claims.find(Boolean);
    assert.equal(lease.deliveryId, id);
    assert.equal(
      await finishNotificationDelivery(pool, A, id, lease.leaseToken),
      false,
    );
    // Crash before ack: wait for DB lease expiry, acquire new fencing token.
    await sleep(1100);
    const second = await claimNotificationDelivery(pool, B);
    assert.equal(second.deliveryId, id);
    assert.equal(second.attempt, 2);
    assert.notEqual(second.leaseToken, lease.leaseToken);
    assert.equal(
      await finishNotificationDelivery(pool, B, id, lease.leaseToken),
      false,
    );
    assert.equal(
      await finishNotificationDelivery(pool, B, id, second.leaseToken, {
        outcome: "retry",
      }),
      true,
    );
    assert.equal(await claimNotificationDelivery(pool, B), null);
    await sleep(2100);
    const third = await claimNotificationDelivery(pool, B);
    assert.equal(third.attempt, 3);
    assert.equal(
      await finishNotificationDelivery(pool, B, id, third.leaseToken, {
        outcome: "retry",
      }),
      true,
    );
    const failed = await list();
    assert.equal(failed.items[0].state, "dead_letter");
    assert.equal(failed.circuits[0].failures, 3);
    await reject(
      await call(other, queue + "/" + id + "/replay", {
        expectedReplayCount: 0,
      }),
      404,
    );
    await reject(
      await call(reviewer.token, queue + "/" + id + "/replay", {
        expectedReplayCount: 0,
      }),
      403,
    );
    await reject(
      await call(
        admin,
        queue + "/" + id + "/replay",
        { expectedReplayCount: 0 },
        { "x-context-binding": "bad" },
      ),
      409,
    );
    const replay = await ok(
      await call(admin, queue + "/" + id + "/replay", {
        expectedReplayCount: 0,
      }),
    );
    assert.equal(replay.replay_count, 1);
    assert.equal(replay.delivery_id, id);
    await reject(
      await call(admin, queue + "/" + id + "/replay", {
        expectedReplayCount: 0,
      }),
      409,
    );
    assert.equal(await claimNotificationDelivery(pool, B), null);
    const secondRun = await start();
    await planNotificationEvent(pool, B);
    assert.equal(await claimNotificationDelivery(pool, B), null);
    // The per-channel circuit cooldown is real; concurrent half-open claims have one probe.
    await sleep(10100);
    const probes = await Promise.all([
      claimNotificationDelivery(pool, B),
      claimNotificationDelivery(pool, B),
    ]);
    assert.equal(probes.filter(Boolean).length, 1);
    const probe = probes.find(Boolean);
    assert.equal(
      await finishNotificationDelivery(
        pool,
        B,
        probe.deliveryId,
        probe.leaseToken,
      ),
      true,
    );
    assert.equal(
      await finishNotificationDelivery(
        pool,
        B,
        probe.deliveryId,
        probe.leaseToken,
      ),
      false,
    );
    assert.equal((await list()).circuits[0].failures, 0);
    const remaining = await claimNotificationDelivery(pool, B);
    assert.ok(remaining && remaining.deliveryId !== probe.deliveryId);
    // Opt-out after plan and claim suppresses instead of emitting a receipt.
    await ok(
      await call(reviewer.token, prefs, {
        event,
        channel: "in_app",
        enabled: false,
        expectedRevision: 0,
      }),
    );
    assert.equal(
      await finishNotificationDelivery(
        pool,
        B,
        remaining.deliveryId,
        remaining.leaseToken,
      ),
      true,
    );
    const final = await list();
    assert.equal(final.items.filter((x) => x.state === "delivered").length, 1);
    assert.equal(final.items.filter((x) => x.state === "suppressed").length, 1);
    const raw = await pool.connect();
    try {
      await raw.query("BEGIN");
      await raw.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      assert.equal(
        (
          await raw.query(
            "SELECT count(*)::int AS n FROM aulentis.notification_delivery_receipts",
          )
        ).rows[0].n,
        1,
      );
      const history = (
        await raw.query(
          "SELECT state,attempts,replay_count FROM aulentis.notification_delivery_events WHERE delivery_id=$1 ORDER BY created_at,id",
          [id],
        )
      ).rows;
      assert.ok(
        history.some((x) => x.state === "dead_letter") &&
          history.some((x) => x.replay_count === 1),
      );
      await assert.rejects(
        raw.query(
          "UPDATE aulentis.notification_delivery_receipts SET content_hash=$1",
          ["0".repeat(64)],
        ),
        { code: "42501" },
      );
      await raw.query("ROLLBACK");
      await raw.query("BEGIN");
      await raw.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      await assert.rejects(
        raw.query(
          "INSERT INTO aulentis.notification_outbox(institution_id,event_type,source_id,scenario) VALUES($1,'workflow.task_pending',$2,'task')",
          [B, randomUUID()],
        ),
        { code: "23514" },
      );
      await raw.query("ROLLBACK");
      await raw.query("BEGIN");
      await raw.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      assert.equal(
        (
          await raw.query(
            "SELECT count(*)::int AS n FROM aulentis.notification_deliveries",
          )
        ).rows[0].n,
        0,
      );
      await raw.query("ROLLBACK");
    } finally {
      await raw.query("ROLLBACK").catch(() => {});
      raw.release();
    }
    // Existing F09 action receipt and terminal transition emit their own source events.
    await ok(await decide(oneRun, reviewer.token), 201);
    await processWorkflowAction(pool, B);
    await processWorkflowAction(pool, B);
    const after = await list();
    assert.equal(after.pending, 2);
    await processNotificationDelivery(pool, B);
    await processNotificationDelivery(pool, B);
    const completed = await list();
    assert.equal(completed.pending, 0);
    assert.equal(
      completed.items.filter(
        (x) =>
          x.event_type === "workflow.notification_requested" &&
          x.state === "delivered",
      ).length,
      1,
    );
    assert.equal(
      completed.items.filter(
        (x) =>
          x.event_type === "workflow.run_finished" && x.state === "delivered",
      ).length,
      1,
    );
    assert.equal(await processNotificationDelivery(pool, B), false);
    assert.ok(secondRun.task_id);
    await ok(
      await call(reviewer.token, prefs, {
        event,
        channel: "in_app",
        enabled: true,
        expectedRevision: 1,
      }),
    );
    await ok(
      await call(reviewer.token, prefs, {
        event,
        channel: "email",
        enabled: true,
        expectedRevision: 0,
      }),
    );
    const thirdRun = await start();
    const fourthRun = await start();
    await planNotificationEvent(pool, B);
    await planNotificationEvent(pool, B);
    const concurrent = await Promise.all([
      claimNotificationDelivery(pool, B),
      claimNotificationDelivery(pool, B),
      claimNotificationDelivery(pool, B),
    ]);
    assert.equal(concurrent.filter(Boolean).length, 2);
    for (const claim of concurrent.filter(Boolean))
      assert.equal(
        await finishNotificationDelivery(
          pool,
          B,
          claim.deliveryId,
          claim.leaseToken,
        ),
        true,
      );
    await processNotificationDelivery(pool, B);
    await processNotificationDelivery(pool, B);
    const channels = (await list()).items.filter((x) =>
      [thirdRun.task_id, fourthRun.task_id].includes(x.source_id),
    );
    assert.equal(channels.length, 4);
    assert.equal(channels.filter((x) => x.state === "delivered").length, 4);
    assert.equal(channels.filter((x) => x.channel === "email").length, 2);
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
    await reject(
      await call(admin, queue, undefined, { origin: productionOrigin }),
      404,
    );
    await reject(
      await call(
        admin,
        queue + "/" + id + "/replay",
        { expectedReplayCount: 0 },
        { origin: productionOrigin },
      ),
      404,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
