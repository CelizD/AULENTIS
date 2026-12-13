import test from "node:test";
import assert from "node:assert/strict";
import { planWorkflowRun } from "../packages/domain/workflow-execution.mjs";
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

const input = {
  trigger: {
    contractVersion: 1,
    kind: "api_event",
    config: { name: "demo.received" },
  },
  event: { kind: "api_event", name: "demo.received" },
  values: { eligible: true },
};
const complete = { nodeId: "task", kind: "task", outcome: "complete" };
test("F09.03 pauses at every human task and never executes an action", () => {
  const draft = sample();
  const start = planWorkflowRun(draft, fields, input, []);
  assert.deepEqual(start, {
    status: "waiting_task",
    nodeId: "task",
    kind: "task",
    error: null,
  });
  const approval = planWorkflowRun(draft, fields, input, [complete]);
  assert.equal(approval.nodeId, "approval");
  const action = planWorkflowRun(draft, fields, input, [
    complete,
    { nodeId: "approval", kind: "approval", outcome: "approve" },
  ]);
  assert.equal(action.status, "waiting_action");
  assert.equal(action.nodeId, "action");
  const rejected = planWorkflowRun(draft, fields, input, [
    complete,
    { nodeId: "approval", kind: "approval", outcome: "reject" },
  ]);
  assert.equal(rejected.status, "completed");
  assert.equal(rejected.nodeId, "rejected");
  assert.equal(
    planWorkflowRun(
      draft,
      fields,
      { ...input, values: { eligible: false } },
      [],
    ).nodeId,
    "rejected",
  );
  assert.equal(
    planWorkflowRun(
      draft,
      fields,
      { ...input, event: { kind: "api_event", name: "demo.other" } },
      [],
    ).status,
    "not_triggered",
  );
  assert.ok(Object.isFrozen(start));
});
test("F09.03 reports reached condition errors, rejects invalid supplied values and invalid persisted outcomes", () => {
  const draft = sample();
  assert.equal(
    planWorkflowRun(draft, fields, { ...input, values: {} }, []).status,
    "failed",
  );
  assert.equal(
    planWorkflowRun(
      draft,
      fields,
      { ...input, values: { eligible: "wrong" } },
      [],
    ).status,
    "failed",
  );
  assert.throws(
    () =>
      planWorkflowRun(draft, fields, input, [
        { nodeId: "task", kind: "task", outcome: "approve" },
      ]),
    /INVALID_PERSISTED_DECISION/,
  );
  const invalid = sample();
  invalid.nodes[1].config.source = "$missing";
  assert.equal(planWorkflowRun(invalid, fields, input, []).status, "failed");
});

test("F09.04 only persisted delivered actions advance the planner", () => {
  const completed = [
    complete,
    { nodeId: "approval", kind: "approval", outcome: "approve" },
  ];
  assert.equal(
    planWorkflowRun(sample(), fields, input, completed).status,
    "waiting_action",
  );
  assert.equal(
    planWorkflowRun(sample(), fields, input, [
      ...completed,
      { nodeId: "action", kind: "action", outcome: "delivered" },
    ]).status,
    "completed",
  );
  assert.throws(
    () =>
      planWorkflowRun(sample(), fields, input, [
        ...completed,
        { nodeId: "action", kind: "action", outcome: "cancelled" },
      ]),
    /INVALID_PERSISTED_DECISION/,
  );
});
