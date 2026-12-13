import {
  compileFormula,
  validateFormulaAst,
  FormulaValidationError,
  FORMULA_LIMITS,
  FORMULA_VERSION,
} from "./formula.mjs";
import { FormulaGraphError, planRecalculation } from "./formula-graph.mjs";
import {
  NumericDomainError,
  PRECISION_VERSION,
  SANDBOX_PRECISION_POLICY_V1 as policy,
  parseDecimal,
  decimalFromInteger,
  decimalFromStudio,
  decimalToInteger,
  decimalToString,
  decimalAdd,
  decimalSubtract,
  decimalMultiply,
  decimalDivide,
  decimalNegate,
  decimalCompare,
  decimalRound,
  decimalSum,
  moneyFromStudio,
  moneyToStudio,
  moneyAdd,
  moneySubtract,
  moneyMultiply,
  moneyDivide,
  moneyRatio,
  moneyNegate,
  moneyCompare,
  moneyRound,
  moneySum,
  roundingPolicy,
} from "./precision.mjs";

export const EVALUATOR_VERSION = 1;
export const EVALUATION_LIMITS = Object.freeze({ maxOperations: 8192 });

export class FormulaEvaluationError extends Error {
  constructor(code, path, causeCode = null, usedOperations = 0) {
    super(code + " at " + path);
    this.name = "FormulaEvaluationError";
    this.code = code;
    this.path = path;
    this.causeCode = causeCode;
    this.usedOperations = usedOperations;
  }
}
function fail(code, path, causeCode = null, usedOperations = 0) {
  throw new FormulaEvaluationError(code, path, causeCode, usedOperations);
}
function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function exact(value, keys, path, code) {
  if (
    !value ||
    typeof value !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    fail(code, path);
  const own = Reflect.ownKeys(value);
  if (
    own.length !== keys.length ||
    own.some(
      (k) =>
        !keys.includes(k) ||
        !Object.hasOwn(Object.getOwnPropertyDescriptor(value, k), "value"),
    )
  )
    fail(code, path);
  return value;
}
function budget(options) {
  const o = exact(
    options,
    ["policyVersion", "maxOperations"],
    "options",
    "INVALID_OPTIONS",
  );
  if (o.policyVersion !== policy.version)
    fail("UNSUPPORTED_POLICY", "options.policyVersion");
  if (
    !Number.isSafeInteger(o.maxOperations) ||
    o.maxOperations < 1 ||
    o.maxOperations > EVALUATION_LIMITS.maxOperations
  )
    fail("INVALID_BUDGET", "options.maxOperations");
  return { max: o.maxOperations, used: 0 };
}
function boundary(fn) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof FormulaValidationError)
      fail("FORMULA_VALIDATION", e.path, e.code);
    if (e instanceof FormulaGraphError)
      fail("GRAPH_VALIDATION", e.path, e.code);
    throw e;
  }
}
function numeric(fn, path, tracker) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof NumericDomainError)
      fail("NUMERIC_ERROR", path, e.code, tracker.used);
    throw e;
  }
}
function normalizeInput(value, field, path, tracker) {
  if (value === null) {
    if (field.required) fail("REQUIRED_INPUT", path);
    return null;
  }
  const invalid = () => fail("INVALID_INPUT", path);
  switch (field.type) {
    case "integer":
      return numeric(() => decimalFromInteger(value), path, tracker);
    case "decimal": {
      if (
        typeof value !== "string" ||
        value.length > 17 ||
        !/^-?(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(value)
      )
        return invalid();
      const scale = value.includes(".") ? value.split(".")[1].length : 0;
      return numeric(
        () => decimalFromStudio(value, FORMULA_LIMITS.precision, scale),
        path,
        tracker,
      );
    }
    case "money": {
      const v = numeric(() => moneyFromStudio(value), path, tracker);
      if (v.currency !== field.currency) fail("INPUT_CURRENCY_MISMATCH", path);
      return v;
    }
    case "text":
      if (
        typeof value !== "string" ||
        value.length > 2000 ||
        !value.isWellFormed() ||
        (field.required && !value.trim())
      )
        return invalid();
      return value;
    case "enum":
      if (typeof value !== "string" || !/^[a-z][a-z0-9_]{0,63}$/.test(value))
        return invalid();
      return value;
    case "date": {
      if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        value.startsWith("0000")
      )
        return invalid();
      const d = new Date(value + "T00:00:00Z");
      if (
        !Number.isFinite(d.valueOf()) ||
        d.toISOString().slice(0, 10) !== value
      )
        return invalid();
      return value;
    }
    case "boolean":
      return typeof value === "boolean" ? value : invalid();
    default:
      return invalid();
  }
}
function inputs(fields, keys, values, tracker) {
  exact(values, keys, "inputs", "INVALID_INPUT_SET");
  const catalog = new Map(fields.map((f) => [f.key, f]));
  return new Map(
    keys.map((key, i) => [
      key,
      normalizeInput(values[key], catalog.get(key), "inputs." + i, tracker),
    ]),
  );
}
function monetary(value) {
  return value?.kind === "money";
}
function decimal(value) {
  return value?.kind === "decimal";
}
function comparison(op, left, right, explicitNull) {
  if (explicitNull)
    return op === "=="
      ? left === null && right === null
      : !(left === null && right === null);
  if (left === null || right === null) return null;
  const cmp = monetary(left)
    ? moneyCompare(left, right)
    : decimal(left)
      ? decimalCompare(left, right)
      : left === right
        ? 0
        : left < right
          ? -1
          : 1;
  switch (op) {
    case "==":
      return cmp === 0;
    case "!=":
      return cmp !== 0;
    case "<":
      return cmp < 0;
    case "<=":
      return cmp <= 0;
    case ">":
      return cmp > 0;
    case ">=":
      return cmp >= 0;
  }
}
function arithmetic(op, left, right) {
  if (left === null || right === null) return null;
  const m = monetary(left),
    n = monetary(right);
  switch (op) {
    case "+":
      return m ? moneyAdd(left, right) : decimalAdd(left, right);
    case "-":
      return m ? moneySubtract(left, right) : decimalSubtract(left, right);
    case "*":
      return m
        ? moneyMultiply(left, right, policy.moneyCalculation)
        : n
          ? moneyMultiply(right, left, policy.moneyCalculation)
          : decimalMultiply(left, right);
    case "/":
      return m && n
        ? moneyRatio(left, right, policy.decimalDivision)
        : m
          ? moneyDivide(left, right, policy.moneyCalculation)
          : decimalDivide(left, right, policy.decimalDivision);
  }
}
function execute(compiled, bindings, tracker, base) {
  const start = tracker.used,
    read = new Set(),
    branches = [];
  function visit(node, path) {
    if (tracker.used >= tracker.max)
      fail("OPERATION_LIMIT", path, null, tracker.used);
    tracker.used++;
    const value = numeric(
      () => {
        switch (node.kind) {
          case "literal":
            return ["integer", "decimal"].includes(node.literalType)
              ? parseDecimal(node.value)
              : node.value;
          case "reference":
            if (!bindings.has(node.key))
              fail("MISSING_BINDING", path, null, tracker.used);
            read.add(node.key);
            return bindings.get(node.key);
          case "unary": {
            const v = visit(node.operand, path + ".operand");
            return v === null || node.op === "+"
              ? v
              : monetary(v)
                ? moneyNegate(v)
                : decimalNegate(v);
          }
          case "binary": {
            const a = visit(node.left, path + ".left"),
              b = visit(node.right, path + ".right");
            if (["==", "!=", "<", "<=", ">", ">="].includes(node.op))
              return comparison(
                node.op,
                a,
                b,
                node.left.inferredType.kind === "null" ||
                  node.right.inferredType.kind === "null",
              );
            return arithmetic(node.op, a, b);
          }
          case "call": {
            if (node.name === "IF") {
              const test = visit(node.args[0], path + ".args.0");
              branches.push({
                path,
                chosen: test === null ? "null" : test ? "then" : "else",
              });
              if (test === null) return null;
              const index = test ? 1 : 2;
              return visit(node.args[index], path + ".args." + index);
            }
            const args = node.args.map((arg, i) =>
              visit(arg, path + ".args." + i),
            );
            if (args.some((v) => v === null)) return null;
            if (node.name === "SUM")
              return monetary(args[0]) ? moneySum(args) : decimalSum(args);
            if (node.name === "ROUND") {
              const p = roundingPolicy(
                decimalToInteger(args[1]),
                policy.roundMode,
              );
              return monetary(args[0])
                ? moneyRound(args[0], p)
                : decimalRound(args[0], p);
            }
            break;
          }
        }
        fail("INVALID_TYPED_NODE", path, null, tracker.used);
      },
      path,
      tracker,
    );
    // Every integer intermediate must remain representable by Studio, even if later widened.
    if (value !== null && node.inferredType.kind === "integer")
      numeric(() => decimalToInteger(value), path, tracker);
    if (value === null && !node.inferredType.nullable)
      fail("UNEXPECTED_NULL", path, null, tracker.used);
    return value;
  }
  const value = visit(compiled.ast, base);
  return {
    value,
    usedOperations: tracker.used - start,
    explanation: { inputsRead: [...read].sort(), branches },
  };
}
function output(type, execution) {
  const v = execution.value;
  return freeze({
    version: EVALUATOR_VERSION,
    languageVersion: FORMULA_VERSION,
    precisionVersion: PRECISION_VERSION,
    policyVersion: policy.version,
    type,
    value:
      v === null
        ? null
        : type.kind === "integer"
          ? decimalToInteger(v)
          : type.kind === "decimal"
            ? decimalToString(v)
            : type.kind === "money"
              ? moneyToStudio(v)
              : v,
    usedOperations: execution.usedOperations,
    explanation: execution.explanation,
  });
}
function evaluate(compiled, fields, values, tracker) {
  const bindings = inputs(fields, compiled.references, values, tracker);
  return output(
    compiled.resultType,
    execute(compiled, bindings, tracker, "ast"),
  );
}
/** Trusted caller supplies authorized catalog and minimal record projection; never typed AST. */
export function evaluateFormula(source, fields, values, options) {
  const tracker = budget(options);
  return evaluate(
    boundary(() => compileFormula(source, fields)),
    fields,
    values,
    tracker,
  );
}
export function evaluateFormulaAst(syntax, fields, values, options) {
  const tracker = budget(options);
  return evaluate(
    boundary(() => validateFormulaAst(syntax, fields)),
    fields,
    values,
    tracker,
  );
}
/** Full atomic evaluation in trusted topological order. No caller-supplied calculated cache. */
export function evaluateFormulaGraph(graph, expectedScope, values, options) {
  const tracker = budget(options);
  boundary(() =>
    planRecalculation(graph, expectedScope, { inputs: [], formulas: [] }),
  );
  const formulas = new Map(graph.formulas.map((f) => [f.key, f]));
  const targets = new Map(graph.fields.map((f) => [f.key, f]));
  const references = [
    ...new Set(
      graph.edges.filter((e) => e.kind === "input").map((e) => e.from),
    ),
  ].sort();
  const bindings = inputs(graph.fields, references, values, tracker);
  const results = graph.order.map((key, i) => {
    const f = formulas.get(key),
      field = targets.get(key);
    const execution = execute(
      f.compiled,
      bindings,
      tracker,
      "formulas." + i + ".ast",
    );
    const type = {
      kind: field.type,
      nullable: !field.required,
      ...(field.type === "money" ? { currency: field.currency } : {}),
    };
    bindings.set(key, execution.value);
    return { key, revision: f.revision, result: output(type, execution) };
  });
  return freeze({
    version: EVALUATOR_VERSION,
    scope: graph.scope,
    policyVersion: policy.version,
    usedOperations: tracker.used,
    results,
  });
}
