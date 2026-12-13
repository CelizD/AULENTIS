import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  claimWorkflowAction,
  finishWorkflowAction,
  processWorkflowAction,
} from "@aulentis/database/security/workflow-actions.mjs";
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
test("AT-F09.06 / AT-X06: complete synthetic purchase, rejection, resubmission, deadline and recovery", async () => {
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
      other = await login(A, "admin-synthetic-a");
    const invite = async (role) => {
      const subject = "purchase-" + role + "-" + randomUUID();
      const i = await store.invite(admin, subject, role);
      const token = await store.login(
        B,
        { subject, mfa: true, sid: randomUUID() },
        i.token,
      );
      return { subject, token };
    };
    const owner = await invite("requester"),
      chief = await invite("reviewer"),
      finance = await invite("reviewer"),
      delegate = await invite("reviewer"),
      substitute = await invite("reviewer");
    const entity = randomUUID(),
      workflow = randomUUID(),
      triggerId = randomUUID();
    const studio = "/api/v1/studio/entities/" + entity,
      base = "/api/v1/workflows/" + workflow,
      runs = "/api/v1/flow-runs",
      tasks = "/api/v1/flow-tasks",
      deadlines = "/api/v1/flow-deadlines";
    const entityDraft = {
      contractVersion: 1,
      entityId: entity,
      name: "Solicitud ficticia de compra",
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
            {
              field: {
                key: "quantity",
                label: "Cantidad",
                type: "integer",
                required: true,
              },
            },
          ],
        },
      ],
    };
    await ok(
      await call(admin, studio + "/draft", {
        expectedRevision: 0,
        draft: entityDraft,
      }),
    );
    await ok(await call(admin, studio + "/publish", { expectedRevision: 1 }));
    const draft = {
      contractVersion: 1,
      entityId: entity,
      schemaRevision: 2,
      name: "Compra: Jefatura y Finanzas",
      nodes: [
        { id: "inicio", type: "start", label: "Inicio", config: {} },
        {
          id: "condicion",
          type: "condition",
          label: "Elegibilidad",
          config: { source: "$eligible" },
        },
        {
          id: "solicitud",
          type: "task",
          label: "Preparar solicitud",
          config: { role: "requester" },
        },
        {
          id: "jefatura",
          type: "approval",
          label: "Jefatura",
          config: { role: "reviewer", separation: true },
        },
        {
          id: "finanzas",
          type: "approval",
          label: "Finanzas",
          config: { role: "reviewer", separation: true },
        },
        {
          id: "recibo",
          type: "action",
          label: "Registro interno",
          config: { action: "audit_marker" },
        },
        {
          id: "aviso",
          type: "action",
          label: "Intención de notificación",
          config: { action: "notification_requested" },
        },
        { id: "aprobada", type: "end", label: "Aprobada", config: {} },
        { id: "rechazada", type: "end", label: "Rechazada", config: {} },
      ],
      edges: [
        { from: "inicio", to: "condicion", route: "next" },
        { from: "condicion", to: "solicitud", route: "true" },
        { from: "condicion", to: "rechazada", route: "false" },
        { from: "solicitud", to: "jefatura", route: "next" },
        { from: "jefatura", to: "finanzas", route: "approve" },
        { from: "jefatura", to: "rechazada", route: "reject" },
        { from: "finanzas", to: "recibo", route: "approve" },
        { from: "finanzas", to: "rechazada", route: "reject" },
        { from: "recibo", to: "aviso", route: "next" },
        { from: "aviso", to: "aprobada", route: "next" },
      ],
    };
    const trigger = {
      contractVersion: 1,
      kind: "api_event",
      config: { name: "demo.received" },
    };
    const register = (expectedRevision, workflowRevision) =>
      call(admin, base + "/triggers/" + triggerId + "/register", {
        expectedRevision,
        workflowRevision,
        definition: trigger,
      });
    await ok(
      await call(admin, base + "/draft", { expectedRevision: 0, draft }),
      201,
    );
    await ok(
      await call(admin, base + "/publish", { expectedRevision: 1 }),
      201,
    );
    await ok(await register(0, 2), 201);
    const input = {
      workflowId: workflow,
      triggerId,
      triggerRevision: 1,
      requesterSubject: owner.subject,
      assignments: {
        solicitud: owner.subject,
        jefatura: chief.subject,
        finanzas: finance.subject,
      },
      event: { kind: "api_event", name: "demo.received" },
      values: { eligible: true, quantity: 2 },
    };
    const setPolicy = async (
      nodeId,
      expectedRevision,
      slaSeconds,
      escalationSubject = null,
    ) =>
      ok(
        await call(admin, deadlines + "/policies", {
          workflowId: workflow,
          workflowRevision: 2,
          nodeId,
          expectedRevision,
          calendar: "continuous",
          slaSeconds,
          escalationSubject,
        }),
      );
    await setPolicy("jefatura", 0, 120);
    await setPolicy("finanzas", 0, 120);
    const start = (id, data = input, token = admin) =>
      call(token, runs + "/" + id + "/start", data);
    const detail = async (id, token = admin) =>
      ok(await call(token, runs + "/" + id));
    const decide = (
      task,
      token,
      outcome,
      decisionId = randomUUID(),
      expectedRevision = task.revision,
    ) =>
      call(token, tasks + "/" + task.task_id + "/decide", {
        decisionId,
        expectedRevision,
        outcome,
      });
    const step = async (task, token, outcome, node, state = "waiting_task") => {
      const r = await ok(await decide(task, token, outcome), 201);
      assert.equal(r.state, state);
      assert.equal(r.node_id, node);
      assert.equal(r.revision, task.revision + 1);
      return r;
    };
    const inbox = async (token) => (await ok(await call(token, tasks))).items;
    // Read the durable journal with the same RLS-scoped runtime role, never a superuser.
    async function journal(id, tenant = B) {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query("SELECT set_config('app.institution_id',$1,true)", [
          tenant,
        ]);
        const query = async (sql) => (await c.query(sql, [id])).rows;
        return {
          run: await query(
            "SELECT r.workflow_revision,r.trigger_revision,w.schema_revision,r.requester_subject,r.actor_subject,r.membership_revision FROM aulentis.workflow_runs r JOIN aulentis.workflow_versions w ON w.institution_id=r.institution_id AND w.workflow_id=r.workflow_id AND w.revision=r.workflow_revision WHERE r.run_id=$1",
          ),
          transitions: await query(
            "SELECT revision,state,node_id,task_id,decision_id,action_job_id,deadline_task_id,error_code FROM aulentis.workflow_run_transitions WHERE run_id=$1 ORDER BY revision",
          ),
          tasks: await query(
            "SELECT t.task_id,t.node_id,t.assigned_subject,t.assigned_revision,l.policy_revision,l.workflow_revision FROM aulentis.workflow_tasks t LEFT JOIN aulentis.workflow_task_deadlines l USING(institution_id,run_id,task_id) WHERE t.run_id=$1 ORDER BY t.node_id",
          ),
          decisions: await query(
            "SELECT decision_id,task_id,expected_revision,outcome,actor_subject,membership_revision FROM aulentis.workflow_decisions WHERE run_id=$1 ORDER BY expected_revision",
          ),
          delegations: await query(
            "SELECT task_id,actor_subject,delegate_subject,delegate_revision FROM aulentis.workflow_task_delegations WHERE run_id=$1",
          ),
          expirations: await query(
            "SELECT task_id,expected_revision,outcome,escalation_subject FROM aulentis.workflow_task_expirations WHERE run_id=$1",
          ),
          jobs: await query(
            "SELECT job_id,node_id,run_revision,state,attempts,cancelled_by FROM aulentis.workflow_action_jobs WHERE run_id=$1 ORDER BY run_revision",
          ),
          receipts: await query(
            "SELECT j.node_id,e.job_id,e.kind FROM aulentis.workflow_action_effects e JOIN aulentis.workflow_action_jobs j USING(institution_id,run_id,job_id) WHERE e.run_id=$1 ORDER BY j.run_revision",
          ),
          events: await query(
            "SELECT j.node_id,e.state,e.attempts FROM aulentis.workflow_action_events e JOIN aulentis.workflow_action_jobs j USING(institution_id,job_id) WHERE j.run_id=$1 ORDER BY j.run_revision,e.created_at",
          ),
        };
      } finally {
        await c.query("ROLLBACK");
        c.release();
      }
    }
    const ordered = (j) =>
      j.transitions.map((t) => [t.revision, t.state, t.node_id]);
    // Every subsequent transition has exactly one persisted cause from its previous step.
    const verifyJournal = async (id, expected) => {
      const j = await journal(id);
      assert.deepEqual(ordered(j), expected);
      assert.equal(j.run.length, 1);
      assert.equal(j.run[0].actor_subject, "admin-synthetic-b");
      assert.equal(j.run[0].requester_subject, owner.subject);
      assert.ok(j.run[0].membership_revision > 0);
      const api = await detail(id);
      assert.deepEqual(
        api.history.map((t) => [t.revision, t.state, t.node_id]),
        expected,
      );
      assert.equal(api.workflowRevision, j.run[0].workflow_revision);
      assert.equal(api.schemaRevision, j.run[0].schema_revision);
      assert.equal(api.triggerRevision, j.run[0].trigger_revision);
      assert.equal(api.initiatorSubject, j.run[0].actor_subject);
      assert.deepEqual(
        api.history
          .slice(1)
          .map((t) => [t.decision_id, t.action_job_id, t.deadline_task_id]),
        j.transitions
          .slice(1)
          .map((t) => [t.decision_id, t.action_job_id, t.deadline_task_id]),
      );
      for (let i = 1; i < j.transitions.length; i++) {
        const prev = j.transitions[i - 1],
          curr = j.transitions[i];
        assert.equal(
          [curr.decision_id, curr.action_job_id, curr.deadline_task_id].filter(
            Boolean,
          ).length,
          1,
        );
        if (curr.decision_id) {
          const d = j.decisions.find((d) => d.decision_id === curr.decision_id);
          assert.ok(d);
          assert.equal(d.expected_revision, prev.revision);
          assert.equal(d.task_id, prev.task_id);
          assert.ok(d.membership_revision > 0);
        } else if (curr.action_job_id) {
          const job = j.jobs.find((job) => job.job_id === curr.action_job_id);
          assert.ok(job);
          assert.equal(job.run_revision, prev.revision);
          assert.equal(job.node_id, prev.node_id);
        } else {
          assert.equal(curr.deadline_task_id, prev.task_id);
          assert.ok(
            j.expirations.some(
              (e) =>
                e.task_id === prev.task_id &&
                e.expected_revision === prev.revision &&
                e.outcome === "expired",
            ),
          );
        }
      }
      assert.equal(j.decisions.length, api.decisions.length);
      assert.deepEqual(
        api.decisions.map((d) => d.actor_subject),
        j.decisions.map((d) => d.actor_subject),
      );
      assert.equal(
        j.receipts.length,
        j.jobs.filter((job) => job.state === "delivered").length,
      );
      assert.equal(
        j.jobs.filter((job) => job.state === "queued" || job.state === "leased")
          .length,
        0,
      );
      assert.equal(
        j.tasks.length,
        j.transitions.filter((t) => t.state === "waiting_task").length,
      );
      assert.equal(j.transitions.at(-1).state, api.state);
      assert.equal(j.transitions.at(-1).error_code, api.error_code);
      return j;
    };
    // Registered rehearsal is read-only and predicts the rejected route.
    const rejectedId = randomUUID();
    const empty = await journal(rejectedId);
    const countRuns = async () => {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query("SELECT set_config('app.institution_id',$1,true)", [B]);
        return (
          await c.query(
            "SELECT count(*)::int AS n FROM aulentis.workflow_runs WHERE workflow_id=$1",
            [workflow],
          )
        ).rows[0].n;
      } finally {
        await c.query("ROLLBACK");
        c.release();
      }
    };
    assert.equal(await countRuns(), 0);
    const preview = await ok(
      await call(admin, base + "/simulate", {
        source: "registered",
        triggerId,
        triggerRevision: 1,
        event: input.event,
        values: input.values,
        decisions: { jefatura: "approve", finanzas: "reject" },
      }),
    );
    assert.equal(preview.status, "completed");
    assert.equal(preview.effectsApplied, false);
    assert.equal(preview.steps.at(-1).nodeId, "rechazada");
    assert.deepEqual(await journal(rejectedId), empty);
    assert.equal(await countRuns(), 0);
    const rejected = await ok(await start(rejectedId), 201);
    assert.equal(rejected.node_id, "solicitud");
    const first = await step(rejected, owner.token, "complete", "jefatura");
    const second = await step(first, chief.token, "approve", "finanzas");
    await reject(await decide(second, chief.token, "approve"), 403);
    await step(second, finance.token, "reject", "rechazada", "completed");
    const rejectedJournal = await verifyJournal(rejectedId, [
      [1, "waiting_task", "solicitud"],
      [2, "waiting_task", "jefatura"],
      [3, "waiting_task", "finanzas"],
      [4, "completed", "rechazada"],
    ]);
    assert.deepEqual(
      rejectedJournal.decisions.map((d) => d.outcome),
      ["complete", "approve", "reject"],
    );
    assert.equal(rejectedJournal.jobs.length, 0);
    // Resubmission is an explicit new run with corrected quantity. The terminal run stays immutable.
    const approvedId = randomUUID(),
      corrected = { ...input, values: { ...input.values, quantity: 3 } };
    const starts = await Promise.all([
      start(approvedId, corrected),
      start(approvedId, corrected),
    ]);
    assert.deepEqual(starts.map((r) => r.status).sort(), [200, 201]);
    const submitted = await ok(
      starts.find((r) => r.status === 201),
      201,
    );
    assert.equal(
      (await ok(starts.find((r) => r.status === 200))).replayed,
      true,
    );
    const pending = await step(submitted, owner.token, "complete", "jefatura");
    // Publish a genuinely different graph and register its next trigger revision mid-flight.
    const later = structuredClone(draft);
    later.name = "Compra revisión posterior";
    later.nodes.find((n) => n.id === "condicion").config.source = "false";
    await ok(
      await call(admin, base + "/draft", { expectedRevision: 2, draft: later }),
      201,
    );
    await ok(
      await call(admin, base + "/publish", { expectedRevision: 3 }),
      201,
    );
    await ok(await register(1, 4), 201);
    const newer = await ok(
      await start(randomUUID(), { ...corrected, triggerRevision: 2 }),
      201,
    );
    assert.equal(newer.workflowRevision, 4);
    assert.equal(newer.node_id, "rechazada");
    await verifyJournal(newer.runId, [[1, "completed", "rechazada"]]);
    // Old run still uses v2. Assign a temporary delegate and enforce exclusivity.
    await ok(
      await call(admin, deadlines + "/" + pending.task_id + "/delegate", {
        delegationId: randomUUID(),
        expectedRevision: pending.revision,
        delegateSubject: delegate.subject,
        durationSeconds: 60,
      }),
    );
    await reject(await decide(pending, chief.token, "approve"), 403);
    assert.ok(
      (await inbox(delegate.token)).some((t) => t.task_id === pending.task_id),
    );
    const races = await Promise.all([
      decide(pending, delegate.token, "approve"),
      decide(pending, delegate.token, "approve"),
    ]);
    assert.deepEqual(races.map((r) => r.status).sort(), [201, 409]);
    const financing = await ok(
      races.find((r) => r.status === 201),
      201,
    );
    assert.equal(financing.workflowRevision, 2);
    assert.equal(financing.triggerRevision, 1);
    assert.equal(financing.node_id, "finanzas");
    await reject(await decide(financing, delegate.token, "approve"), 403);
    const decisionId = randomUUID();
    const waiting = await ok(
      await decide(financing, finance.token, "approve", decisionId),
      201,
    );
    assert.equal(waiting.state, "waiting_action");
    assert.equal(waiting.node_id, "recibo");
    const replay = await ok(
      await decide(financing, finance.token, "approve", decisionId),
    );
    assert.equal(replay.replayed, true);
    assert.equal(replay.revision, waiting.revision);
    // Worker crash after durable claim: one claim, recover a fresh lease, fence stale worker.
    const claims = await Promise.all([
      claimWorkflowAction(pool, B, { leaseMs: 1000 }),
      claimWorkflowAction(pool, B, { leaseMs: 1000 }),
    ]);
    assert.equal(claims.filter(Boolean).length, 1);
    const lost = claims.find(Boolean);
    assert.equal(lost.jobId, (await journal(approvedId)).jobs[0].job_id);
    await sleep(1200);
    const recovered = await claimWorkflowAction(pool, B);
    assert.equal(recovered.jobId, lost.jobId);
    assert.equal(recovered.attempt, 2);
    assert.equal(
      await finishWorkflowAction(pool, B, lost.jobId, lost.leaseToken),
      false,
    );
    assert.equal(
      await finishWorkflowAction(
        pool,
        B,
        recovered.jobId,
        recovered.leaseToken,
      ),
      true,
    );
    assert.equal(
      await finishWorkflowAction(
        pool,
        B,
        recovered.jobId,
        recovered.leaseToken,
      ),
      false,
    );
    assert.equal(await processWorkflowAction(pool, B), true);
    assert.equal(await processWorkflowAction(pool, B), false);
    const approvedJournal = await verifyJournal(approvedId, [
      [1, "waiting_task", "solicitud"],
      [2, "waiting_task", "jefatura"],
      [3, "waiting_task", "finanzas"],
      [4, "waiting_action", "recibo"],
      [5, "waiting_action", "aviso"],
      [6, "completed", "aprobada"],
    ]);
    assert.deepEqual(
      approvedJournal.decisions.map((d) => d.actor_subject),
      [owner.subject, delegate.subject, finance.subject],
    );
    assert.deepEqual(
      approvedJournal.jobs.map((j) => j.attempts),
      [2, 1],
    );
    assert.deepEqual(
      approvedJournal.receipts.map((r) => r.kind),
      ["audit_marker", "notification_requested"],
    );
    assert.deepEqual(
      approvedJournal.events
        .filter((e) => e.node_id === "recibo")
        .map((e) => [e.state, e.attempts]),
      [
        ["queued", 0],
        ["leased", 1],
        ["leased", 2],
        ["delivered", 2],
      ],
    );
    assert.deepEqual(
      approvedJournal.delegations.map((d) => [
        d.actor_subject,
        d.delegate_subject,
      ]),
      [["admin-synthetic-b", delegate.subject]],
    );
    assert.deepEqual(await journal(rejectedId), rejectedJournal);
    const own = await detail(approvedId, owner.token);
    assert.equal(own.state, "completed");
    assert.ok(!JSON.stringify(own).includes("actor_subject"));
    assert.ok(!Object.hasOwn(own, "initiatorSubject"));
    assert.ok(own.history.every((t) => !Object.hasOwn(t, "decision_id")));
    await reject(await call(other, runs + "/" + approvedId), 404);
    await reject(await call(finance.token, runs + "/" + approvedId), 404);
    assert.deepEqual(await journal(approvedId, A), empty);
    // SLA changes affect only new tasks. Escalated Finance can reject; no effect enters the queue.
    await setPolicy("finanzas", 1, 1, substitute.subject);
    const escalated = await ok(await start(randomUUID()), 201);
    const e1 = await step(escalated, owner.token, "complete", "jefatura");
    const e2 = await step(e1, chief.token, "approve", "finanzas");
    await sleep(1200);
    await reject(await decide(e2, finance.token, "approve"), 403);
    const expirations = await Promise.all([
      processWorkflowDeadline(pool, B),
      processWorkflowDeadline(pool, B),
    ]);
    assert.deepEqual(expirations.sort(), [false, true]);
    assert.ok(
      (await inbox(substitute.token)).some(
        (t) => t.task_id === e2.task_id && t.escalated,
      ),
    );
    await step(e2, substitute.token, "reject", "rechazada", "completed");
    const ej = await verifyJournal(escalated.runId, [
      [1, "waiting_task", "solicitud"],
      [2, "waiting_task", "jefatura"],
      [3, "waiting_task", "finanzas"],
      [4, "completed", "rechazada"],
    ]);
    assert.deepEqual(
      ej.expirations.map((e) => [e.outcome, e.escalation_subject]),
      [["escalated", substitute.subject]],
    );
    assert.equal(ej.decisions.at(-1).actor_subject, substitute.subject);
    assert.equal(ej.jobs.length, 0);
    assert.equal(
      ej.tasks.find((t) => t.node_id === "finanzas").policy_revision,
      2,
    );
    assert.equal(
      approvedJournal.tasks.find((t) => t.node_id === "finanzas")
        .policy_revision,
      1,
    );
    // No eligible substitute: terminal failed at the second approval, no financial side effect.
    await setPolicy("finanzas", 2, 1);
    const timed = await ok(await start(randomUUID()), 201);
    const t1 = await step(timed, owner.token, "complete", "jefatura");
    const t2 = await step(t1, chief.token, "approve", "finanzas");
    await sleep(1200);
    await reject(await decide(t2, finance.token, "approve"), 403);
    assert.equal(await processWorkflowDeadline(pool, B), true);
    assert.equal(await processWorkflowDeadline(pool, B), false);
    const tj = await verifyJournal(timed.runId, [
      [1, "waiting_task", "solicitud"],
      [2, "waiting_task", "jefatura"],
      [3, "waiting_task", "finanzas"],
      [4, "failed", "finanzas"],
    ]);
    assert.equal(tj.transitions.at(-1).error_code, "DEADLINE_EXPIRED");
    assert.equal(tj.expirations[0].outcome, "expired");
    assert.equal(tj.decisions.length, 2);
    assert.equal(tj.jobs.length, 0);
    assert.equal(await processWorkflowAction(pool, B), false);
    // Cancellation after both human approvals must fence the active worker.
    await setPolicy("finanzas", 3, 120);
    const cancelled = await ok(await start(randomUUID()), 201);
    const c1 = await step(cancelled, owner.token, "complete", "jefatura");
    const c2 = await step(c1, chief.token, "approve", "finanzas");
    await step(c2, finance.token, "approve", "recibo", "waiting_action");
    const leased = await claimWorkflowAction(pool, B);
    assert.equal(leased.jobId, (await journal(cancelled.runId)).jobs[0].job_id);
    await ok(
      await call(admin, "/api/v1/flow-jobs/" + leased.jobId + "/cancel", {
        expectedRevision: 4,
      }),
    );
    assert.equal(
      await finishWorkflowAction(pool, B, leased.jobId, leased.leaseToken),
      false,
    );
    const cj = await verifyJournal(cancelled.runId, [
      [1, "waiting_task", "solicitud"],
      [2, "waiting_task", "jefatura"],
      [3, "waiting_task", "finanzas"],
      [4, "waiting_action", "recibo"],
      [5, "cancelled", "recibo"],
    ]);
    assert.equal(cj.jobs[0].cancelled_by, "admin-synthetic-b");
    assert.equal(cj.receipts.length, 0);
    assert.equal(await processWorkflowAction(pool, B), false);
    const adminPage = await call(admin, "/auth/flow-runs/" + approvedId);
    const ownerPage = await call(owner.token, "/auth/flow-runs/" + approvedId);
    assert.equal(adminPage.status, 200);
    assert.equal(ownerPage.status, 200);
    const adminHtml = await adminPage.text(),
      ownerHtml = await ownerPage.text();
    assert.ok(adminHtml.includes("Inició: admin-synthetic-b"));
    assert.ok(adminHtml.includes(approvedJournal.jobs[0].job_id));
    assert.ok(!ownerHtml.includes(approvedJournal.jobs[0].job_id));
    assert.ok(!ownerHtml.includes("Inició:"));
    assert.ok(requestCount < 60);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
