import { compileFormula, FormulaValidationError } from "./formula.mjs";

export const WORKFLOW_LIMITS = Object.freeze({
  nodes: 30,
  edges: 60,
  source: 1024,
  name: 100,
  label: 80,
  bytes: 48_000,
});
export const WORKFLOW_ROUTES = Object.freeze({
  start: Object.freeze(["next"]),
  condition: Object.freeze(["true", "false"]),
  task: Object.freeze(["next"]),
  approval: Object.freeze(["approve", "reject"]),
  action: Object.freeze(["next"]),
  end: Object.freeze([]),
});
const roles = ["admin", "reviewer", "requester"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const key = /^[a-z][a-z0-9_]{0,31}$/;
export class WorkflowValidationError extends Error {
  constructor(code, nodeId = null) {
    super(code);
    this.code = code;
    this.nodeId = nodeId;
  }
}
const fail = (code, id = null) => {
  throw new WorkflowValidationError(code, id);
};
function dataObject(value, names) {
  if (
    !value ||
    typeof value !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    return false;
  const ds = Object.getOwnPropertyDescriptors(value);
  return (
    Reflect.ownKeys(ds).length === names.length &&
    names.every(
      (n) =>
        Object.hasOwn(ds, n) &&
        Object.hasOwn(ds[n], "value") &&
        ds[n].enumerable,
    )
  );
}
function items(value, max) {
  if (
    !Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Array.prototype ||
    value.length > max
  )
    fail("WORKFLOW_LIMIT");
  const ds = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(ds).length !== value.length + 1) fail("WORKFLOW_SHAPE");
  for (let i = 0; i < value.length; i++)
    if (
      !Object.hasOwn(ds, i) ||
      !Object.hasOwn(ds[i], "value") ||
      !ds[i].enumerable
    )
      fail("WORKFLOW_SHAPE");
  return value;
}
const title = (v, max) =>
  typeof v === "string" &&
  v.length > 0 &&
  v.length <= max &&
  v.trim() === v &&
  !/[\p{Cc}\p{Cf}]/u.test(v);
const id = (v) => typeof v === "string" && key.test(v);
function freeze(v) {
  if (v && typeof v === "object") {
    for (const x of Object.values(v)) freeze(x);
    Object.freeze(v);
  }
  return v;
}
function normalizeNode(n) {
  if (
    !dataObject(n, ["id", "type", "label", "config"]) ||
    !id(n.id) ||
    typeof n.type !== "string" ||
    !Object.hasOwn(WORKFLOW_ROUTES, n.type) ||
    !title(n.label, WORKFLOW_LIMITS.label)
  )
    fail("WORKFLOW_NODE");
  let config;
  switch (n.type) {
    case "condition":
      if (
        !dataObject(n.config, ["source"]) ||
        !title(n.config.source, WORKFLOW_LIMITS.source)
      )
        fail("WORKFLOW_CONFIG", n.id);
      config = { source: n.config.source };
      break;
    case "task":
      if (!dataObject(n.config, ["role"]) || !roles.includes(n.config.role))
        fail("WORKFLOW_CONFIG", n.id);
      config = { role: n.config.role };
      break;
    case "approval":
      if (
        !dataObject(n.config, ["role", "separation"]) ||
        !["admin", "reviewer"].includes(n.config.role) ||
        n.config.separation !== true
      )
        fail("WORKFLOW_CONFIG", n.id);
      config = { role: n.config.role, separation: true };
      break;
    case "action":
      if (
        !dataObject(n.config, ["action"]) ||
        !["audit_marker", "notification_requested"].includes(n.config.action)
      )
        fail("WORKFLOW_CONFIG", n.id);
      config = { action: n.config.action };
      break;
    default:
      if (!dataObject(n.config, [])) fail("WORKFLOW_CONFIG", n.id);
      config = {};
  }
  return { id: n.id, type: n.type, label: n.label, config };
}
/** Draft validation permits unfinished routing; never accepts unknown fields or dangling endpoints. */
export function normalizeWorkflowDraft(input) {
  if (
    !dataObject(input, [
      "contractVersion",
      "entityId",
      "schemaRevision",
      "name",
      "nodes",
      "edges",
    ]) ||
    input.contractVersion !== 1 ||
    typeof input.entityId !== "string" ||
    !uuid.test(input.entityId) ||
    !Number.isSafeInteger(input.schemaRevision) ||
    input.schemaRevision < 1 ||
    input.schemaRevision > 10000 ||
    !title(input.name, WORKFLOW_LIMITS.name)
  )
    fail("WORKFLOW_SHAPE");
  const nodes = items(input.nodes, WORKFLOW_LIMITS.nodes).map(normalizeNode);
  const byId = new Map();
  for (const n of nodes) {
    if (byId.has(n.id)) fail("WORKFLOW_DUPLICATE_NODE", n.id);
    byId.set(n.id, n);
  }
  const connections = new Set();
  const edges = items(input.edges, WORKFLOW_LIMITS.edges).map((e) => {
    if (
      !dataObject(e, ["from", "to", "route"]) ||
      !id(e.from) ||
      !id(e.to) ||
      typeof e.route !== "string" ||
      !byId.has(e.from) ||
      !byId.has(e.to) ||
      !WORKFLOW_ROUTES[byId.get(e.from).type].includes(e.route)
    )
      fail("WORKFLOW_EDGE");
    const k = e.from + ":" + e.route;
    if (connections.has(k)) fail("WORKFLOW_DUPLICATE_ROUTE", e.from);
    connections.add(k);
    return { from: e.from, to: e.to, route: e.route };
  });
  const result = {
    contractVersion: 1,
    entityId: input.entityId,
    schemaRevision: input.schemaRevision,
    name: input.name,
    nodes,
    edges,
  };
  if (
    new TextEncoder().encode(JSON.stringify(result)).length >
    WORKFLOW_LIMITS.bytes
  )
    fail("WORKFLOW_LIMIT");
  return freeze(result);
}
/** The supplied catalog must come from the pinned, authorized Studio schema. No runtime evaluation. */
export function compileWorkflow(input, fields) {
  const draft = normalizeWorkflowDraft(input),
    nodes = new Map(draft.nodes.map((n) => [n.id, n]));
  const starts = draft.nodes.filter((n) => n.type === "start");
  if (starts.length !== 1) fail("WORKFLOW_START");
  if (!draft.nodes.some((n) => n.type === "end")) fail("WORKFLOW_END");
  const outgoing = new Map(draft.nodes.map((n) => [n.id, []]));
  const indegree = new Map(draft.nodes.map((n) => [n.id, 0]));
  for (const e of draft.edges) {
    if (e.to === starts[0].id) fail("WORKFLOW_START_INCOMING", e.to);
    outgoing.get(e.from).push(e);
    indegree.set(e.to, indegree.get(e.to) + 1);
  }
  const conditions = [];
  for (const n of draft.nodes) {
    const required = WORKFLOW_ROUTES[n.type];
    if (required.length !== outgoing.get(n.id).length)
      fail("WORKFLOW_MISSING_ROUTE", n.id);
    if (n.type === "condition") {
      try {
        const compiled = compileFormula(n.config.source, fields);
        if (
          compiled.resultType.kind !== "boolean" ||
          compiled.resultType.nullable
        )
          fail("WORKFLOW_CONDITION_TYPE", n.id);
        conditions.push({ id: n.id, compiled });
      } catch (e) {
        if (e instanceof FormulaValidationError)
          fail("WORKFLOW_CONDITION_INVALID", n.id);
        throw e;
      }
    }
  }
  // Kahn across *all* nodes (including disconnected cycles), deterministic with draft order.
  const queue = draft.nodes
      .filter((n) => indegree.get(n.id) === 0)
      .map((n) => n.id),
    order = [];
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    order.push(current);
    for (const e of outgoing.get(current)) {
      const n = indegree.get(e.to) - 1;
      indegree.set(e.to, n);
      if (n === 0) queue.push(e.to);
    }
  }
  if (order.length !== nodes.size) fail("WORKFLOW_CYCLE");
  const reached = new Set([starts[0].id]);
  for (const current of order)
    if (reached.has(current))
      for (const e of outgoing.get(current)) reached.add(e.to);
  if (reached.size !== nodes.size) fail("WORKFLOW_ORPHAN");
  const terminal = new Set();
  for (const current of [...order].reverse()) {
    if (
      nodes.get(current).type === "end" ||
      (outgoing.get(current).length &&
        outgoing.get(current).every((e) => terminal.has(e.to)))
    )
      terminal.add(current);
  }
  if (terminal.size !== nodes.size) fail("WORKFLOW_NO_EXIT");
  return freeze({
    contractVersion: 1,
    draft,
    startId: starts[0].id,
    order,
    conditions,
  });
}
