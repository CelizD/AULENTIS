// F08.03 — pure version-pinned dependency compiler and invalidation planner.
// It produces plans, not calculated results; no persistence, I/O or authorization.
import {
  FORMULA_VERSION,
  FORMULA_LIMITS,
  FormulaValidationError,
  compileFormula,
  validateFormulaAst,
} from "./formula.mjs";
import { PRECISION_VERSION } from "./precision.mjs";

export const GRAPH_VERSION = 1;
export const GRAPH_LIMITS = Object.freeze({
  fields: FORMULA_LIMITS.fields,
  formulas: FORMULA_LIMITS.fields,
  edges: 400,
  sourceBytes: 65536,
  revision: 2147483647,
});
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const KEY = /^[a-z][a-z0-9_]{0,63}$/;
const SCALAR = new Set([
  "integer",
  "decimal",
  "money",
  "text",
  "boolean",
  "date",
  "enum",
]);
const compareKey = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// Only this process's validated, immutable graphs may be scheduled. A serialized
// or caller-constructed graph must be rebuilt from trusted scope/definitions.
const trustedGraphs = new WeakMap();

export class FormulaGraphError extends Error {
  constructor(code, path, causeCode = null, cycle = []) {
    super(code + " at " + path);
    this.name = "FormulaGraphError";
    this.code = code;
    this.path = path;
    this.causeCode = causeCode;
    // Cycle keys are authorized schema metadata, never input values. Do not log
    // or expose them outside the original authorized scope.
    this.cycle = Object.freeze([...cycle]);
  }
}
function fail(code, path, causeCode = null, cycle = []) {
  throw new FormulaGraphError(code, path, causeCode, cycle);
}
function exact(value, keys, path, code = "INVALID_OBJECT") {
  if (
    !value ||
    typeof value !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    fail(code, path);
  const actual = Reflect.ownKeys(value);
  if (
    actual.length !== keys.length ||
    actual.some(
      (k) =>
        !keys.includes(k) ||
        !Object.hasOwn(Object.getOwnPropertyDescriptor(value, k), "value"),
    )
  )
    fail(code, path);
  return value;
}
function list(value, max, path) {
  if (
    !Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Array.prototype ||
    value.length > max ||
    Reflect.ownKeys(value).length !== value.length + 1
  )
    fail("INVALID_LIST", path);
  for (let i = 0; i < value.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
    if (!descriptor || !Object.hasOwn(descriptor, "value"))
      fail("INVALID_LIST", path);
  }
  return value;
}
function key(value, path) {
  if (typeof value !== "string" || !KEY.test(value)) fail("INVALID_KEY", path);
  return value;
}
function revision(value, path) {
  if (
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > GRAPH_LIMITS.revision
  )
    fail("INVALID_REVISION", path);
  return value;
}
function readScope(input, path = "scope") {
  const s = exact(
    input,
    ["institutionId", "entityId", "schemaRevision", "graphRevision"],
    path,
    "INVALID_SCOPE",
  );
  if (
    typeof s.institutionId !== "string" ||
    !UUID.test(s.institutionId) ||
    typeof s.entityId !== "string" ||
    !UUID.test(s.entityId)
  )
    fail("INVALID_SCOPE", path);
  return {
    institutionId: s.institutionId,
    entityId: s.entityId,
    schemaRevision: revision(s.schemaRevision, path + ".schemaRevision"),
    graphRevision: revision(s.graphRevision, path + ".graphRevision"),
  };
}
function sameEntity(a, b) {
  return a.institutionId === b.institutionId && a.entityId === b.entityId;
}
function sameScope(a, b) {
  return (
    sameEntity(a, b) &&
    a.schemaRevision === b.schemaRevision &&
    a.graphRevision === b.graphRevision
  );
}
function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}
function syntaxCall(fn, path) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof FormulaValidationError)
      fail("FORMULA_VALIDATION", path, e.code);
    throw e;
  }
}
function catalog(input) {
  list(input, GRAPH_LIMITS.fields, "fields");
  // Delegate the exact descriptor and reserved-key checks to F08.01,
  // even for a graph with no formulas; do not fork its domain contract.
  syntaxCall(
    () =>
      validateFormulaAst(
        { kind: "literal", literalType: "integer", value: "0" },
        input,
      ),
    "fields",
  );
  const fields = input
    .map((f) => ({
      key: f.key,
      type: f.type,
      required: f.required,
      ...(f.type === "money" ? { currency: f.currency } : {}),
    }))
    .sort((a, b) => compareKey(a.key, b.key));
  return { fields, byKey: new Map(fields.map((f) => [f.key, f])) };
}
function checkResult(target, result, path) {
  if (!SCALAR.has(target.type)) fail("UNSUPPORTED_TARGET", path);
  if (target.required && result.nullable) fail("NULLABLE_TARGET", path);
  if (result.kind === "null") return; // optional scalar output; evaluator owns null propagation.
  if (
    target.type === "money" &&
    result.kind === "money" &&
    target.currency !== result.currency
  )
    fail("TARGET_CURRENCY_MISMATCH", path);
  if (
    target.type === result.kind ||
    (target.type === "decimal" && result.kind === "integer") ||
    (target.type === "text" && result.kind === "enum")
  )
    return;
  fail("TARGET_TYPE_MISMATCH", path);
}
function readDefinitions(input, scope, byKey) {
  const defs = new Map();
  let sourceBytes = 0;
  const encoder = new TextEncoder();
  for (const [i, item] of list(
    input,
    GRAPH_LIMITS.formulas,
    "formulas",
  ).entries()) {
    const path = "formulas." + i;
    const d = exact(
      item,
      [
        "key",
        "revision",
        "schemaRevision",
        "languageVersion",
        "precisionVersion",
        "source",
        "dependencyVersions",
      ],
      path,
    );
    const field = key(d.key, path + ".key");
    if (!byKey.has(field)) fail("UNKNOWN_TARGET", path + ".key");
    if (!SCALAR.has(byKey.get(field).type))
      fail("UNSUPPORTED_TARGET", path + ".key");
    if (defs.has(field)) fail("DUPLICATE_TARGET", path + ".key");
    const rev = revision(d.revision, path + ".revision");
    if (
      revision(d.schemaRevision, path + ".schemaRevision") !==
      scope.schemaRevision
    )
      fail("SCHEMA_REVISION_MISMATCH", path + ".schemaRevision");
    if (
      d.languageVersion !== FORMULA_VERSION ||
      d.precisionVersion !== PRECISION_VERSION
    )
      fail("UNSUPPORTED_CONTRACT_VERSION", path);
    if (typeof d.source !== "string")
      fail("FORMULA_VALIDATION", path + ".source", "INVALID_SOURCE");
    if (d.source.length > FORMULA_LIMITS.source)
      fail("FORMULA_VALIDATION", path + ".source", "SOURCE_LIMIT");
    const bytes = encoder.encode(d.source).length;
    if (bytes > FORMULA_LIMITS.source)
      fail("FORMULA_VALIDATION", path + ".source", "SOURCE_LIMIT");
    sourceBytes += bytes;
    if (sourceBytes > GRAPH_LIMITS.sourceBytes)
      fail("GRAPH_SOURCE_LIMIT", "formulas");
    const pins = new Map();
    for (const [j, pin] of list(
      d.dependencyVersions,
      GRAPH_LIMITS.fields,
      path + ".dependencyVersions",
    ).entries()) {
      const p = path + ".dependencyVersions." + j;
      exact(pin, ["key", "revision"], p);
      const k = key(pin.key, p + ".key");
      if (pins.has(k)) fail("DUPLICATE_DEPENDENCY_PIN", p);
      pins.set(k, revision(pin.revision, p + ".revision"));
    }
    const definition = {
      key: field,
      revision: rev,
      schemaRevision: scope.schemaRevision,
      languageVersion: FORMULA_VERSION,
      precisionVersion: PRECISION_VERSION,
      source: d.source,
      dependencyVersions: [...pins.entries()]
        .sort(([a], [b]) => compareKey(a, b))
        .map(([key, revision]) => ({ key, revision })),
    };
    defs.set(field, { definition, path, pins });
  }
  return defs;
}
function findCycle(keys, dependencies) {
  const state = new Map(),
    stack = [];
  function visit(k) {
    state.set(k, 1);
    stack.push(k);
    for (const dep of dependencies.get(k)) {
      if (state.get(dep) === 1)
        return [...stack.slice(stack.indexOf(dep)), dep];
      if (!state.has(dep)) {
        const cycle = visit(dep);
        if (cycle) return cycle;
      }
    }
    stack.pop();
    state.set(k, 2);
    return null;
  }
  for (const k of keys) {
    if (!state.has(k)) {
      const cycle = visit(k);
      if (cycle) return cycle;
    }
  }
  return [];
}
function topological(keys, dependencies, reverse) {
  const indegree = new Map(keys.map((k) => [k, dependencies.get(k).length]));
  const ready = keys.filter((k) => indegree.get(k) === 0),
    order = [];
  while (ready.length) {
    ready.sort(compareKey);
    const k = ready.shift();
    order.push(k);
    for (const dependent of reverse.get(k)) {
      const incoming = indegree.get(dependent) - 1;
      indegree.set(dependent, incoming);
      if (incoming === 0) ready.push(dependent);
    }
  }
  if (order.length !== keys.length)
    fail("CYCLE_DETECTED", "formulas", null, findCycle(keys, dependencies));
  return order;
}

/**
 * Caller supplies one authorized, versioned Studio scope and field projection.
 * Derive every edge from validated F08.01 syntax; explicit pins are not evidence
 * of authorization or references. Never use an untrusted client graph as a plan.
 */
export function compileFormulaGraph(scopeInput, fieldInput, definitionInput) {
  const scope = readScope(scopeInput),
    { fields, byKey } = catalog(fieldInput);
  const defs = readDefinitions(definitionInput, scope, byKey);
  const keys = [...defs.keys()].sort(compareKey);
  const reverse = new Map(fields.map((f) => [f.key, []]));
  const dependencies = new Map();
  const compiled = [],
    edges = [];
  for (const k of keys) {
    const { definition, path, pins } = defs.get(k);
    const formula = syntaxCall(
      () => compileFormula(definition.source, fields),
      path + ".source",
    );
    checkResult(byKey.get(k), formula.resultType, path + ".target");
    const direct = [];
    // A reference in either IF branch is a direct dependency regardless of
    // runtime control flow. Pin every computed dependency and only those.
    for (const ref of formula.references) {
      const sourceDef = defs.get(ref);
      if (sourceDef) {
        if (!pins.has(ref))
          fail("MISSING_DEPENDENCY_PIN", path + ".dependencyVersions");
        if (pins.get(ref) !== sourceDef.definition.revision)
          fail("DEPENDENCY_REVISION_MISMATCH", path + ".dependencyVersions");
        direct.push(ref);
      }
      if (edges.length >= GRAPH_LIMITS.edges)
        fail("GRAPH_EDGE_LIMIT", "formulas");
      edges.push({
        from: ref,
        to: k,
        kind: sourceDef ? "formula" : "input",
        ...(sourceDef ? { revision: sourceDef.definition.revision } : {}),
      });
      reverse.get(ref).push(k);
    }
    if (
      pins.size !== direct.length ||
      [...pins.keys()].some((p) => !direct.includes(p))
    )
      fail("UNEXPECTED_DEPENDENCY_PIN", path + ".dependencyVersions");
    dependencies.set(k, direct);
    compiled.push({ ...definition, compiled: formula });
  }
  for (const targets of reverse.values()) targets.sort(compareKey);
  edges.sort((a, b) => compareKey(a.from, b.from) || compareKey(a.to, b.to));
  const order = topological(keys, dependencies, reverse);
  const graph = freeze({
    version: GRAPH_VERSION,
    scope,
    fields,
    formulas: compiled,
    edges,
    order,
  });
  trustedGraphs.set(graph, {
    byKey,
    reverse,
    defs,
    order,
    fieldSignature: JSON.stringify(fields),
    signature: JSON.stringify({
      schemaRevision: scope.schemaRevision,
      fields,
      definitions: keys.map((k) => defs.get(k).definition),
    }),
  });
  return graph;
}
function internal(graph) {
  if (!graph || typeof graph !== "object" || !trustedGraphs.has(graph))
    fail("UNVERIFIED_GRAPH", "graph");
  return trustedGraphs.get(graph);
}
function changedKeys(value, path, state, formula) {
  const result = new Set();
  for (const [i, k] of list(value, GRAPH_LIMITS.fields, path).entries()) {
    const p = path + "." + i;
    key(k, p);
    if (!state.byKey.has(k) || state.defs.has(k) !== formula)
      fail("INVALID_CHANGE_KEY", p);
    if (result.has(k)) fail("DUPLICATE_CHANGE_KEY", p);
    result.add(k);
  }
  return [...result].sort(compareKey);
}
function schedule(graph, state, inputs, formulas, removed = [], full = false) {
  const seen = new Set(),
    affected = new Set(),
    queue = [...inputs, ...formulas];
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i];
    if (seen.has(k)) continue;
    seen.add(k);
    if (state.defs.has(k)) affected.add(k);
    for (const dependent of state.reverse.get(k) || [])
      if (!seen.has(dependent)) queue.push(dependent);
  }
  const order = state.order.filter((k) => affected.has(k));
  const work = order.map((key) => ({
    key,
    revision: state.defs.get(key).definition.revision,
  }));
  return freeze({
    scope: { ...graph.scope },
    changedInputs: [...inputs],
    changedFormulas: [...formulas],
    order,
    work,
    removed: [...removed],
    full,
  });
}
/** Record-field changes and explicit current-formula invalidation. No record values. */
export function planRecalculation(graph, expectedScope, changes) {
  const state = internal(graph);
  const scope = readScope(expectedScope, "expectedScope");
  if (!sameScope(graph.scope, scope)) fail("SCOPE_MISMATCH", "expectedScope");
  const c = exact(changes, ["inputs", "formulas"], "changes");
  const inputs = changedKeys(c.inputs, "changes.inputs", state, false);
  const formulas = changedKeys(c.formulas, "changes.formulas", state, true);
  return schedule(graph, state, inputs, formulas);
}
/**
 * Compare two authorized snapshots. Same-revision formula metadata is immutable;
 * compute impacted formulas from actual changes, not client-supplied deltas.
 */
export function planGraphTransition(previous, next) {
  const old = internal(previous),
    current = internal(next);
  const a = previous.scope,
    b = next.scope;
  if (!sameEntity(a, b)) fail("SCOPE_MISMATCH", "next.scope");
  if (b.schemaRevision < a.schemaRevision || b.graphRevision < a.graphRevision)
    fail("STALE_GRAPH", "next.scope");
  if (b.graphRevision === a.graphRevision) {
    if (old.signature !== current.signature)
      fail("GRAPH_REVISION_CONFLICT", "next.scope");
    return schedule(next, current, [], []);
  }
  const full = b.schemaRevision !== a.schemaRevision;
  if (!full && old.fieldSignature !== current.fieldSignature)
    fail("SCHEMA_DRIFT", "next.fields");
  const changed = [],
    removed = [];
  for (const [k, item] of current.defs) {
    const before = old.defs.get(k)?.definition,
      after = item.definition;
    if (!before) {
      changed.push(k);
      continue;
    }
    if (after.revision < before.revision)
      fail("STALE_FORMULA_REVISION", "next.formulas");
    if (
      after.revision === before.revision &&
      JSON.stringify(after) !== JSON.stringify(before)
    )
      fail("FORMULA_REVISION_CONFLICT", "next.formulas");
    if (after.revision !== before.revision) changed.push(k);
  }
  for (const k of old.defs.keys()) if (!current.defs.has(k)) removed.push(k);
  removed.sort(compareKey);
  // On a schema upgrade no cached formula result is reusable. A removed formula
  // becomes an input only if the key still exists; invalidate those dependents.
  const inputs = removed.filter((k) => current.byKey.has(k));
  const formulas = full
    ? [...current.defs.keys()].sort(compareKey)
    : changed.sort(compareKey);
  return schedule(next, current, inputs, formulas, removed, full);
}
