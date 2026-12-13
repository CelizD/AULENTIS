import test from "node:test";
import assert from "node:assert/strict";
import { migrate } from "../../../packages/database/migrate.mjs";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { processWorkflowAction } from "@aulentis/database/security/workflow-actions.mjs";
import { processWorkflowDeadline } from "@aulentis/database/security/workflow-deadlines.mjs";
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
test("AT-F10.01: additive 028→029 upgrade preserves the F09 journal and is idempotent", async () => {
  const admin = createPool(process.env.TEST_DATABASE_URL);
  const tables = [
    "workflow_runs",
    "workflow_tasks",
    "workflow_decisions",
    "workflow_run_transitions",
    "workflow_action_jobs",
    "workflow_action_effects",
    "workflow_task_deadlines",
  ];
  const snapshot = async () => {
    const result = {};
    for (const table of tables) {
      // Only compare counts and digests of ordered synthetic rows; never print input/session values.
      result[table] = (
        await admin.query(
          `SELECT count(*)::int AS n, md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY to_jsonb(t)::text),'')) AS digest FROM aulentis.${table} t`,
        )
      ).rows[0];
    }
    return result;
  };
  try {
    const before = await snapshot();
    const applied = await migrate(process.env.TEST_DATABASE_URL, {
      through: 29,
    });
    if (process.env.TEST_F10_UPGRADE === "1") {
      assert.deepEqual(
        applied.map((a) => a.name),
        ["029_notification_preferences.sql"],
      );
      assert.ok(
        before.workflow_runs.n > 0 && before.workflow_run_transitions.n > 0,
      );
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int AS n FROM aulentis.notification_preferences",
          )
        ).rows[0].n,
        0,
      );
    }
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(
      await migrate(process.env.TEST_DATABASE_URL, { through: 29 }),
      [],
    );
  } finally {
    await admin.end();
  }
});
test("AT-F10.01: authoritative notification audience, preferences, delegation, scope and no delivery", async () => {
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
      reviewer = await invite("reviewer"),
      delegate = await invite("reviewer"),
      unrelated = await invite("reviewer");
    const prefs = "/api/v1/notification-preferences",
      preview = "/api/v1/notification-audience";
    const taskEvent = "workflow.task_pending",
      finishEvent = "workflow.run_finished",
      actionEvent = "workflow.notification_requested";
    const set = (token, event, channel, enabled, expectedRevision) =>
      call(token, prefs, { event, channel, enabled, expectedRevision });
    const plan = (event, sourceId, token = admin) =>
      call(token, preview, { event, sourceId });
    const recipients = async (event, id) => {
      const r = await ok(await plan(event, id));
      assert.equal(r.effectsApplied, false);
      assert.equal(r.mode, "preview");
      assert.equal(r.eventKey, event + ":" + id);
      return r.recipients.map((x) => [
        x.subject,
        x.channel,
        x.preferenceRevision,
      ]);
    };
    assert.equal(
      (await ok(await call(reviewer.token, prefs))).preferences.length,
      6,
    );
    await reject(await call(weak, prefs), 403);
    await reject(
      await call(reviewer.token, prefs, {
        event: taskEvent,
        channel: "sms",
        enabled: true,
        expectedRevision: 0,
      }),
      400,
    );
    await reject(
      await call(reviewer.token, prefs, {
        event: taskEvent,
        channel: "in_app",
        enabled: false,
        expectedRevision: 0,
        subject: owner.subject,
      }),
      400,
    );
    await reject(
      await call(
        reviewer.token,
        prefs,
        {
          event: taskEvent,
          channel: "in_app",
          enabled: false,
          expectedRevision: 0,
        },
        { "x-context-binding": "incorrect" },
      ),
      409,
    );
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
    const policy = (expectedRevision, slaSeconds, escalationSubject = null) =>
      call(admin, deadlines + "/policies", {
        workflowId: workflow,
        workflowRevision: 2,
        nodeId: "revision",
        expectedRevision,
        slaSeconds,
        calendar: "continuous",
        escalationSubject,
      });
    await ok(await policy(0, 120));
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
    const run = await start();
    assert.deepEqual(await recipients(taskEvent, run.task_id), [
      [reviewer.subject, "in_app", 0],
    ]);
    await reject(await plan(taskEvent, run.task_id, other), 404);
    await reject(await plan(taskEvent, run.task_id, unrelated.token), 403);
    await reject(await plan(taskEvent, run.task_id, weak), 403);
    await reject(
      await call(admin, preview, {
        event: taskEvent,
        sourceId: run.task_id,
        recipients: [unrelated.subject],
      }),
      400,
    );
    await reject(await plan(finishEvent, run.runId), 404);
    await reject(await plan(actionEvent, randomUUID()), 404);
    // An unrelated enabled address cannot create eligibility. A race on a preference
    // revision creates one immutable version, not two.
    await ok(await set(unrelated.token, taskEvent, "email", true, 0));
    const race = await Promise.all([
      set(reviewer.token, taskEvent, "in_app", false, 0),
      set(reviewer.token, taskEvent, "in_app", false, 0),
    ]);
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
    assert.deepEqual(await recipients(taskEvent, run.task_id), []);
    await ok(await set(reviewer.token, taskEvent, "email", true, 0));
    assert.deepEqual(await recipients(taskEvent, run.task_id), [
      [reviewer.subject, "email", 1],
    ]);
    const grant = await ok(
      await call(admin, deadlines + "/" + run.task_id + "/delegate", {
        delegationId: randomUUID(),
        expectedRevision: run.revision,
        delegateSubject: delegate.subject,
        durationSeconds: 60,
      }),
    );
    assert.deepEqual(await recipients(taskEvent, run.task_id), [
      [delegate.subject, "in_app", 0],
    ]);
    await ok(await set(delegate.token, taskEvent, "in_app", false, 0));
    assert.deepEqual(await recipients(taskEvent, run.task_id), []);
    await ok(
      await call(admin, deadlines + "/" + grant.delegation_id + "/revoke", {}),
    );
    assert.deepEqual(await recipients(taskEvent, run.task_id), [
      [reviewer.subject, "email", 1],
    ]);
    const page = await call(owner.token, "/auth/notification-preferences");
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.ok(html.includes("Preferencias de notificaciones"));
    assert.ok(!html.includes(reviewer.subject));
    const form = await fetch(origin + "/auth/notification-preferences", {
      method: "POST",
      headers: {
        cookie: "aul-session=" + owner.token,
        origin,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        context_binding: hash(owner.token),
        payload: JSON.stringify({
          event: finishEvent,
          channel: "in_app",
          enabled: false,
          expectedRevision: 0,
        }),
      }),
      redirect: "manual",
    });
    assert.equal(form.status, 303);
    await ok(await set(owner.token, finishEvent, "email", true, 0));
    assert.equal(
      (await ok(await decide(run, reviewer.token), 201)).state,
      "waiting_action",
    );
    await reject(await plan(taskEvent, run.task_id), 404);
    const jobs = async () =>
      (await store.workflowActionJobs(admin)).items.filter(
        (j) => j.run_id === run.runId,
      );
    const marker = (await jobs()).find((j) => j.node_id === "marca");
    assert.equal(await processWorkflowAction(pool, B), true);
    await reject(await plan(actionEvent, marker.job_id), 404);
    const notification = (await jobs()).find((j) => j.node_id === "aviso");
    await reject(await plan(actionEvent, notification.job_id), 404);
    assert.equal(await processWorkflowAction(pool, B), true);
    assert.equal(await processWorkflowAction(pool, B), false);
    assert.deepEqual(await recipients(actionEvent, notification.job_id), [
      [owner.subject, "in_app", 0],
    ]);
    assert.deepEqual(await recipients(finishEvent, run.runId), [
      [owner.subject, "email", 1],
    ]);
    assert.deepEqual(await recipients(finishEvent, run.runId), [
      [owner.subject, "email", 1],
    ]);
    // Deadline first blocks the original, then exactly the designated substitute becomes eligible.
    await ok(await policy(1, 1, unrelated.subject));
    const expired = await start();
    await sleep(1200);
    assert.deepEqual(await recipients(taskEvent, expired.task_id), []);
    assert.equal(await processWorkflowDeadline(pool, B), true);
    assert.deepEqual(await recipients(taskEvent, expired.task_id), [
      [unrelated.subject, "in_app", 0],
      [unrelated.subject, "email", 1],
    ]);
    await ok(await decide(expired, unrelated.token, "reject"), 201);
    assert.deepEqual(await recipients(finishEvent, expired.runId), [
      [owner.subject, "email", 1],
    ]);
    // Suspend requester: neither historical source grants access or delivery eligibility.
    const membership = (await store.membershipDetails(admin)).find(
      (m) => m.subject === owner.subject,
    );
    await store.manageMembership(admin, {
      subject: owner.subject,
      action: "suspend",
      revision: membership.revision,
    });
    assert.deepEqual(await recipients(finishEvent, run.runId), []);
    assert.deepEqual(await recipients(actionEvent, notification.job_id), []);
    await reject(await call(owner.token, prefs), 401);
    // Direct runtime guard: a valid admin session cannot write another subject's preference.
    const raw = await pool.connect();
    try {
      await raw.query("BEGIN");
      await raw.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      const reviewerRevision = (
        await raw.query(
          "SELECT revision FROM aulentis.memberships WHERE subject=$1",
          [reviewer.subject],
        )
      ).rows[0].revision;
      await assert.rejects(
        raw.query(
          "INSERT INTO aulentis.notification_preferences(institution_id,subject,event_type,channel,revision,enabled,membership_revision,session_hash) VALUES($1,$2,$3,'in_app',2,true,$4,$5)",
          [
            B,
            reviewer.subject,
            taskEvent,
            reviewerRevision,
            hash(admin.split(".")[1]),
          ],
        ),
        { code: "23514" },
      );
      await raw.query("ROLLBACK");
      await raw.query("BEGIN");
      await raw.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      assert.equal(
        (
          await raw.query(
            "SELECT count(*)::int AS n FROM aulentis.notification_preferences WHERE subject=$1",
            [reviewer.subject],
          )
        ).rows[0].n,
        0,
      );
      await raw.query("ROLLBACK");
      await raw.query("BEGIN");
      await raw.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      const history = (
        await raw.query(
          "SELECT revision,enabled FROM aulentis.notification_preferences WHERE subject=$1 AND event_type=$2 AND channel='in_app' ORDER BY revision",
          [reviewer.subject, taskEvent],
        )
      ).rows;
      assert.deepEqual(history, [{ revision: 1, enabled: false }]);
      await assert.rejects(
        raw.query(
          "UPDATE aulentis.notification_preferences SET enabled=true WHERE subject=$1",
          [reviewer.subject],
        ),
        { code: "42501" },
      );
      await raw.query("ROLLBACK");
    } finally {
      raw.release();
    }
    assert.ok(requestCount < 60);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
