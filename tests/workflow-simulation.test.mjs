import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeTrigger,
  matchWorkflowTrigger,
  simulateWorkflow,
  WorkflowSimulationError,
} from "../packages/domain/workflow-simulation.mjs";
const entityId = "00000000-0000-4000-8000-000000000001";
const fields = [
  { key: "eligible", type: "boolean", required: true },
  { key: "optional", type: "boolean", required: false },
  { key: "amount", type: "money", currency: "MXN", required: true },
];
const n = (id, type, config = {}) => ({ id, type, label: id, config });
const e = (from, to, route = "next") => ({ from, to, route });
const sample = () => ({
  contractVersion: 1,
  entityId,
  schemaRevision: 1,
  name: "Solicitud sintética",
  nodes: [
    n("start", "start"),
    n("eligible", "condition", { source: "$eligible" }),
    n("task", "task", { role: "requester" }),
    n("approval", "approval", { role: "reviewer", separation: true }),
    n("action", "action", { action: "notification_requested" }),
    n("approved", "end"),
    n("rejected", "end"),
  ],
  edges: [
    e("start", "eligible"),
    e("eligible", "task", "true"),
    e("eligible", "rejected", "false"),
    e("task", "approval"),
    e("approval", "action", "approve"),
    e("approval", "rejected", "reject"),
    e("action", "approved"),
  ],
});

const trigger = (kind, config) => ({ contractVersion: 1, kind, config });
const changed = trigger("record_changed", { field: "eligible" });
const event = { kind: "record_changed", changedFields: ["eligible"] };
const run = (draft = sample(), overrides = {}) =>
  simulateWorkflow(draft, fields, {
    trigger: changed,
    event,
    values: { eligible: true },
    decisions: {},
    ...overrides,
  });
test("F09.02 catalog matches field, exact UTC date and named API events without real event handling", () => {
  for (const [t, yes, no] of [
    [changed, event, { kind: "record_changed", changedFields: ["optional"] }],
    [
      trigger("scheduled_date", { date: "2028-02-29" }),
      { kind: "scheduled_date", date: "2028-02-29" },
      { kind: "scheduled_date", date: "2028-03-01" },
    ],
    [
      trigger("api_event", { name: "demo.received" }),
      { kind: "api_event", name: "demo.received" },
      { kind: "api_event", name: "demo.other" },
    ],
  ]) {
    assert.equal(matchWorkflowTrigger(t, yes, fields).matched, true);
    assert.equal(
      matchWorkflowTrigger(t, no, fields).reason,
      "EVENT_SELECTOR_MISMATCH",
    );
    assert.ok(Object.isFrozen(normalizeTrigger(t, fields).config));
  }
  assert.equal(
    matchWorkflowTrigger(
      changed,
      { kind: "api_event", name: "demo.received" },
      fields,
    ).reason,
    "EVENT_KIND_MISMATCH",
  );
});
test("F09.02 validates declarations and events, rejects arbitrary properties, code, invalid dates, duplicate and unknown fields", () => {
  for (const t of [
    trigger("record_changed", { field: "missing" }),
    trigger("scheduled_date", { date: "2027-02-29" }),
    trigger("api_event", { name: "https://example.test" }),
    { ...changed, execute: true },
    trigger("api_event", { name: "x", url: "external" }),
  ])
    assert.throws(() => normalizeTrigger(t, fields), WorkflowSimulationError);
  for (const e of [
    { kind: "record_changed", changedFields: ["eligible", "eligible"] },
    { kind: "record_changed", changedFields: ["missing"] },
    { kind: "api_event", name: "x", payload: {} },
    { kind: "scheduled_date", date: "2026-02-30" },
  ])
    assert.throws(
      () => matchWorkflowTrigger(changed, e, fields),
      WorkflowSimulationError,
    );
  const accessor = {
    get field() {
      throw Error("getter executed");
    },
  };
  assert.throws(
    () => normalizeTrigger(trigger("record_changed", accessor), fields),
    WorkflowSimulationError,
  );
});
test("F09.02 deterministic path preview, explicit approval, symbolic roles/actions and no effects", () => {
  const d = sample(),
    before = structuredClone(d);
  const waiting = run(d);
  assert.equal(waiting.status, "awaiting_decision");
  assert.equal(waiting.steps.at(-1).role, "reviewer");
  assert.equal(
    waiting.steps.find((s) => s.nodeId === "task").role,
    "requester",
  );
  const approved = run(d, { decisions: { approval: "approve" } });
  assert.equal(approved.status, "completed");
  assert.equal(
    approved.steps.find((s) => s.type === "action").action,
    "notification_requested",
  );
  assert.equal(approved.steps.at(-1).nodeId, "approved");
  assert.equal(
    run(d, { decisions: { approval: "reject" } }).steps.at(-1).nodeId,
    "rejected",
  );
  assert.equal(
    run(d, { values: { eligible: false } }).steps.at(-1).nodeId,
    "rejected",
  );
  const missed = run(d, {
    event: { kind: "record_changed", changedFields: ["optional"] },
  });
  assert.equal(missed.status, "not_triggered");
  assert.deepEqual(missed.steps, []);
  for (const result of [waiting, approved, missed]) {
    assert.equal(result.effectsApplied, false);
    assert.ok(Object.isFrozen(result.steps));
    assert.equal(Object.hasOwn(result, "values"), false);
  }
  assert.deepEqual(approved, run(d, { decisions: { approval: "approve" } }));
  assert.deepEqual(d, before);
});
test("F09.02 structural and runtime errors are contained, invalid values rejected even on unused branch", () => {
  const invalid = sample();
  invalid.nodes[1].config.source = "$missing";
  const r = run(invalid);
  assert.equal(r.status, "invalid_workflow");
  assert.equal(r.error.code, "WORKFLOW_CONDITION_INVALID");
  const missing = run(sample(), { values: {} });
  assert.equal(missing.status, "condition_error");
  assert.equal(missing.error.code, "MISSING_SIMULATION_INPUT");
  assert.equal(
    run(sample(), { values: { eligible: "not boolean" } }).status,
    "invalid_input",
  );
  assert.equal(
    run(sample(), {
      values: { eligible: true, amount: { amountMinor: 123, currency: "USD" } },
    }).status,
    "invalid_input",
  );
  assert.throws(
    () => run(sample(), { values: { eligible: true, unknown: "private" } }),
    WorkflowSimulationError,
  );
  assert.throws(
    () => run(sample(), { decisions: { task: "approve" } }),
    WorkflowSimulationError,
  );
  const division = sample();
  division.nodes[1].config.source = "1 / $denominator > 0";
  const result = simulateWorkflow(
    division,
    [...fields, { key: "denominator", type: "integer", required: true }],
    { trigger: changed, event, values: { denominator: 0 }, decisions: {} },
  );
  assert.equal(result.status, "condition_error");
  assert.equal(result.error.nodeId, "eligible");
  assert.equal(result.effectsApplied, false);
});
