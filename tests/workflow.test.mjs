import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeWorkflowDraft,
  compileWorkflow,
  WorkflowValidationError,
} from "../packages/domain/workflow.mjs";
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
const fails = (fn, code) =>
  assert.throws(
    fn,
    (x) => x instanceof WorkflowValidationError && x.code === code,
  );
test("F09.01 all six node types, deterministic topological order, typed conditions, immutable canonical snapshot", () => {
  const d = sample(),
    a = compileWorkflow(d, fields),
    b = compileWorkflow(structuredClone(d), fields);
  assert.deepEqual(a, b);
  assert.equal(a.startId, "start");
  assert.equal(a.order.length, 7);
  assert.equal(a.conditions[0].compiled.resultType.kind, "boolean");
  assert.ok(Object.isFrozen(a.draft.nodes[1].config));
  assert.ok(Object.isFrozen(a.draft.edges));
  assert.ok(Object.isFrozen(a.order));
  d.nodes[1].config.source = "false";
  assert.equal(a.draft.nodes[1].config.source, "$eligible");
  for (const edge of a.draft.edges)
    assert.ok(a.order.indexOf(edge.from) < a.order.indexOf(edge.to));
});
test("F09.01 drafts can be incomplete; publication rejects absent start/end and missing branches", () => {
  const d = sample();
  d.edges = d.edges.filter((x) => x.route !== "reject");
  assert.doesNotThrow(() => normalizeWorkflowDraft(d));
  fails(() => compileWorkflow(d, fields), "WORKFLOW_MISSING_ROUTE");
  const blank = { ...sample(), nodes: [], edges: [] };
  fails(() => compileWorkflow(blank, fields), "WORKFLOW_START");
  const noEnd = { ...sample(), nodes: [n("start", "start")], edges: [] };
  fails(() => compileWorkflow(noEnd, fields), "WORKFLOW_END");
});
test("F09.01 rejects orphan, indirect cycle, self-loop, and incoming edge into start", () => {
  const d = sample();
  d.nodes.push(n("orphan", "end"));
  fails(() => compileWorkflow(d, fields), "WORKFLOW_ORPHAN");
  const cycle = sample();
  cycle.edges.find((x) => x.from === "action").to = "task";
  fails(() => compileWorkflow(cycle, fields), "WORKFLOW_CYCLE");
  const direct = sample();
  direct.edges.find((x) => x.from === "task").to = "task";
  fails(() => compileWorkflow(direct, fields), "WORKFLOW_CYCLE");
  const incoming = sample();
  incoming.edges.find((x) => x.from === "task").to = "start";
  fails(() => compileWorkflow(incoming, fields), "WORKFLOW_START_INCOMING");
});
test("F09.01 rejects duplicate and unknown edges, unsupported actions, role escalation and disabled separation", () => {
  let d = sample();
  d.edges.push(e("start", "approved"));
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_DUPLICATE_ROUTE");
  d = sample();
  d.edges[0].to = "unknown";
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_EDGE");
  d = sample();
  d.edges.push(e("approved", "start"));
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_EDGE");
  d = sample();
  d.nodes[4].config.action = "send_payment";
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_CONFIG");
  d = sample();
  d.nodes[3].config.role = "requester";
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_CONFIG");
  d = sample();
  d.nodes[3].config.separation = false;
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_CONFIG");
  d = sample();
  d.nodes.push({ ...d.nodes[0] });
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_DUPLICATE_NODE");
});
test("F09.01 conditions reuse F08 DSL; unknown field, nullable or non-boolean result and arbitrary code fail", () => {
  for (const [source, code] of [
    ["$optional", "WORKFLOW_CONDITION_TYPE"],
    ["$amount", "WORKFLOW_CONDITION_TYPE"],
    ["$missing", "WORKFLOW_CONDITION_INVALID"],
    ["fetch('https://invalid.test')", "WORKFLOW_CONDITION_INVALID"],
    ["$amount > 1", "WORKFLOW_CONDITION_INVALID"],
  ]) {
    const d = sample();
    d.nodes[1].config.source = source;
    fails(() => compileWorkflow(d, fields), code);
  }
});
test("F09.01 strict bounded JSON, invalid provenance, getters, sparse arrays and injection-shaped objects", () => {
  let d = sample();
  d.institutionId = entityId;
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_SHAPE");
  d = sample();
  d.schemaRevision = 0;
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_SHAPE");
  d = sample();
  d.nodes = Array(31).fill(n("x", "end"));
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_LIMIT");
  d = sample();
  d.edges = Array(61).fill(e("start", "eligible"));
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_LIMIT");
  d = sample();
  delete d.nodes[0];
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_SHAPE");
  d = sample();
  let called = false;
  Object.defineProperty(d.nodes[0], "label", {
    enumerable: true,
    get() {
      called = true;
      return "x";
    },
  });
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_NODE");
  assert.equal(called, false);
  d = sample();
  d.nodes[0].type = Object.create(null);
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_NODE");
  d = sample();
  d.nodes[0].config = JSON.parse('{"__proto__":{"injected":true}}');
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_CONFIG");
  d = sample();
  d.nodes[0].label = "hidden\u0000text";
  fails(() => normalizeWorkflowDraft(d), "WORKFLOW_NODE");
});
