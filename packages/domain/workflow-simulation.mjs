import { compileWorkflow, WorkflowValidationError } from "./workflow.mjs";
import {
  evaluateFormula,
  FormulaEvaluationError,
  EVALUATION_LIMITS,
} from "./formula-evaluator.mjs";

export const TRIGGER_CATALOG = Object.freeze([
  Object.freeze({ kind: "record_changed", selector: "field" }),
  Object.freeze({ kind: "scheduled_date", selector: "date" }),
  Object.freeze({ kind: "api_event", selector: "name" }),
]);
export const SIMULATION_LIMITS = Object.freeze({
  inputs: 40,
  decisions: 30,
  inputBytes: 48000,
  maxOperations: EVALUATION_LIMITS.maxOperations,
});
const names = new Set(TRIGGER_CATALOG.map((x) => x.kind));
const key = /^[a-z][a-z0-9_]{0,63}$/;
const eventName = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*){0,3}$/;
const scalar = new Set([
  "integer",
  "decimal",
  "money",
  "text",
  "boolean",
  "date",
  "enum",
]);
export class WorkflowSimulationError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
const fail = (code) => {
  throw new WorkflowSimulationError(code);
};
function own(value, max) {
  if (
    !value ||
    typeof value !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    fail("SIMULATION_SHAPE");
  const ds = Object.getOwnPropertyDescriptors(value),
    keys = Reflect.ownKeys(ds);
  if (
    keys.length > max ||
    keys.some(
      (k) =>
        typeof k !== "string" ||
        !Object.hasOwn(ds[k], "value") ||
        !ds[k].enumerable,
    )
  )
    fail("SIMULATION_SHAPE");
  return Object.fromEntries(keys.map((k) => [k, ds[k].value]));
}
function exact(value, keys) {
  const obj = own(value, keys.length);
  if (
    Object.keys(obj).length !== keys.length ||
    !keys.every((k) => Object.hasOwn(obj, k))
  )
    fail("SIMULATION_SHAPE");
  return obj;
}
const date = (v) => {
  if (
    typeof v !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(v) ||
    v.startsWith("0000")
  )
    return false;
  const d = new Date(v + "T00:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === v;
};
const named = (v) =>
  typeof v === "string" && v.length <= 64 && eventName.test(v);
const fieldKey = (v) => typeof v === "string" && key.test(v);
function catalog(fields) {
  return new Map(
    fields.filter((f) => scalar.has(f.type)).map((f) => [f.key, f]),
  );
}
export function normalizeTrigger(input, fields) {
  const x = exact(input, ["contractVersion", "kind", "config"]);
  if (x.contractVersion !== 1 || !names.has(x.kind)) fail("INVALID_TRIGGER");
  let config;
  if (x.kind === "record_changed") {
    const { field } = exact(x.config, ["field"]);
    if (!fieldKey(field) || !catalog(fields).has(field)) fail("TRIGGER_FIELD");
    config = { field };
  } else if (x.kind === "scheduled_date") {
    const v = exact(x.config, ["date"]);
    if (!date(v.date)) fail("TRIGGER_DATE");
    config = { date: v.date };
  } else {
    const { name } = exact(x.config, ["name"]);
    if (!named(name)) fail("TRIGGER_EVENT_NAME");
    config = { name };
  }
  return Object.freeze({
    contractVersion: 1,
    kind: x.kind,
    config: Object.freeze(config),
  });
}
function event(input, fields) {
  const x = own(input, 2);
  if (!names.has(x.kind)) fail("INVALID_EVENT");
  if (x.kind === "record_changed") {
    const v = exact(x, ["kind", "changedFields"]),
      a = v.changedFields;
    if (
      !Array.isArray(a) ||
      Object.getPrototypeOf(a) !== Array.prototype ||
      a.length === 0 ||
      a.length > 40
    )
      fail("EVENT_FIELDS");
    const ds = Object.getOwnPropertyDescriptors(a);
    if (Reflect.ownKeys(ds).length !== a.length + 1) fail("EVENT_FIELDS");
    const allowed = catalog(fields),
      fieldsSeen = new Set();
    for (let i = 0; i < a.length; i++) {
      const d = ds[i];
      if (
        !d ||
        !Object.hasOwn(d, "value") ||
        !d.enumerable ||
        !fieldKey(d.value) ||
        !allowed.has(d.value) ||
        fieldsSeen.has(d.value)
      )
        fail("EVENT_FIELDS");
      fieldsSeen.add(d.value);
    }
    return { kind: x.kind, changedFields: [...fieldsSeen] };
  }
  if (x.kind === "scheduled_date") {
    const v = exact(x, ["kind", "date"]);
    if (!date(v.date)) fail("EVENT_DATE");
    return v;
  }
  const v = exact(x, ["kind", "name"]);
  if (!named(v.name)) fail("EVENT_NAME");
  return v;
}
export function matchWorkflowTrigger(trigger, input, fields) {
  const t = normalizeTrigger(trigger, fields),
    e = event(input, fields);
  const matched =
    t.kind === e.kind &&
    (t.kind === "record_changed"
      ? e.changedFields.includes(t.config.field)
      : t.kind === "scheduled_date"
        ? e.date === t.config.date
        : e.name === t.config.name);
  return Object.freeze({
    kind: t.kind,
    matched,
    reason: matched
      ? "MATCHED"
      : t.kind !== e.kind
        ? "EVENT_KIND_MISMATCH"
        : "EVENT_SELECTOR_MISMATCH",
  });
}
function valuesOf(values, fields) {
  const v = own(values, SIMULATION_LIMITS.inputs),
    allowed = catalog(fields);
  const result = Object.create(null);
  for (const [k, x] of Object.entries(v)) {
    if (!allowed.has(k)) fail("SIMULATION_INPUT_FIELD");
    // Strictly normalize only primitive values and the exact Studio money envelope.
    if (
      x === null ||
      typeof x === "boolean" ||
      typeof x === "number" ||
      typeof x === "string"
    ) {
      if (
        (typeof x === "number" && !Number.isSafeInteger(x)) ||
        (typeof x === "string" && (x.length > 2000 || !x.isWellFormed()))
      )
        fail("SIMULATION_INPUT_VALUE");
      result[k] = x;
    } else if (allowed.get(k).type === "money") {
      const m = exact(x, ["amountMinor", "currency"]);
      if (
        !Number.isSafeInteger(m.amountMinor) ||
        !["MXN", "USD"].includes(m.currency)
      )
        fail("SIMULATION_INPUT_VALUE");
      result[k] = m;
    } else fail("SIMULATION_INPUT_VALUE");
  }
  if (
    new TextEncoder().encode(JSON.stringify(result)).length >
    SIMULATION_LIMITS.inputBytes
  )
    fail("SIMULATION_LIMIT");
  return result;
}
function decisionsOf(input, workflow) {
  const v = own(input, SIMULATION_LIMITS.decisions),
    approvals = new Set(
      workflow.draft.nodes
        .filter((n) => n.type === "approval")
        .map((n) => n.id),
    );
  for (const [k, x] of Object.entries(v))
    if (!approvals.has(k) || !["approve", "reject"].includes(x))
      fail("SIMULATION_DECISION");
  return v;
}
function freeze(x) {
  if (x && typeof x === "object") {
    for (const v of Object.values(x)) freeze(v);
    Object.freeze(x);
  }
  return x;
}
/** Pure preview: no adapters, I/O, real decisions, actor resolution, execution or clocks.
 * Only node ids, symbolic roles, hypothetical routes, safe error codes and operation counts are returned. */
export function simulateWorkflow(draft, fields, input) {
  const request = exact(input, ["trigger", "event", "values", "decisions"]);
  const match = matchWorkflowTrigger(request.trigger, request.event, fields);
  const values = valuesOf(request.values, fields);
  let graph;
  let steps = [],
    used = 0;
  const finish = (status, error = null) =>
    freeze({
      contractVersion: 1,
      mode: "simulation",
      effectsApplied: false,
      status,
      trigger: match,
      usedOperations: used,
      steps,
      error,
    });
  try {
    graph = compileWorkflow(draft, fields);
  } catch (e) {
    if (e instanceof WorkflowValidationError)
      return finish("invalid_workflow", {
        code: e.code,
        nodeId: e.nodeId,
        causeCode: null,
      });
    throw e;
  }
  const decisions = decisionsOf(request.decisions, graph);
  const call = (source, projected) => {
    if (used >= SIMULATION_LIMITS.maxOperations)
      throw new FormulaEvaluationError(
        "OPERATION_LIMIT",
        "simulation",
        null,
        0,
      );
    try {
      const r = evaluateFormula(source, fields, projected, {
        policyVersion: 1,
        maxOperations: SIMULATION_LIMITS.maxOperations - used,
      });
      used += r.usedOperations;
      return r;
    } catch (e) {
      if (e instanceof FormulaEvaluationError) used += e.usedOperations;
      throw e;
    }
  };
  // All supplied values are validated even when a different path would not use them.
  for (const [k, v] of Object.entries(values)) {
    try {
      call("$" + k, { [k]: v });
    } catch (e) {
      if (e instanceof FormulaEvaluationError)
        return finish("invalid_input", {
          code: e.code,
          nodeId: null,
          causeCode: e.causeCode,
        });
      throw e;
    }
  }
  if (!match.matched) return finish("not_triggered");
  const nodes = new Map(graph.draft.nodes.map((n) => [n.id, n])),
    conds = new Map(graph.conditions.map((c) => [c.id, c.compiled]));
  const edges = new Map(
    graph.draft.edges.map((e) => [e.from + ":" + e.route, e.to]),
  );
  let id = graph.startId;
  for (let i = 0; i < graph.draft.nodes.length; i++) {
    const n = nodes.get(id);
    let route = "next",
      role = null,
      action = null,
      condition = null;
    if (n.type === "end") {
      steps.push({
        nodeId: id,
        type: n.type,
        route: null,
        role,
        action,
        condition,
      });
      return finish("completed");
    }
    if (n.type === "condition") {
      const compiled = conds.get(id),
        projected = Object.create(null);
      for (const k of compiled.references) {
        if (!Object.hasOwn(values, k))
          return finish("condition_error", {
            code: "MISSING_SIMULATION_INPUT",
            nodeId: id,
            causeCode: null,
          });
        projected[k] = values[k];
      }
      try {
        condition = call(n.config.source, projected).value;
        if (typeof condition !== "boolean")
          return finish("condition_error", {
            code: "NON_BOOLEAN_CONDITION",
            nodeId: id,
            causeCode: null,
          });
        route = condition ? "true" : "false";
      } catch (e) {
        if (e instanceof FormulaEvaluationError)
          return finish("condition_error", {
            code: e.code,
            nodeId: id,
            causeCode: e.causeCode,
          });
        throw e;
      }
    } else if (n.type === "task") {
      role = n.config.role;
    } else if (n.type === "approval") {
      role = n.config.role;
      if (!Object.hasOwn(decisions, id)) {
        steps.push({
          nodeId: id,
          type: n.type,
          route: null,
          role,
          action,
          condition,
        });
        return finish("awaiting_decision");
      }
      route = decisions[id];
    } else if (n.type === "action") {
      action = n.config.action;
    }
    steps.push({ nodeId: id, type: n.type, route, role, action, condition });
    id = edges.get(id + ":" + route);
  }
  return finish("invalid_workflow", {
    code: "WORKFLOW_LIMIT",
    nodeId: null,
    causeCode: null,
  });
}
