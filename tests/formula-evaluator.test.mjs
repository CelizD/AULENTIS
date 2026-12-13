import assert from "node:assert/strict";
import test from "node:test";
import { compileFormula } from "@aulentis/domain/formula";
import { compileFormulaGraph } from "@aulentis/domain/formula-graph";
import {
  evaluateFormula,
  evaluateFormulaAst,
  evaluateFormulaGraph,
  FormulaEvaluationError,
  EVALUATION_LIMITS,
} from "@aulentis/domain/formula-evaluator";

const options = {
  policyVersion: 1,
  maxOperations: EVALUATION_LIMITS.maxOperations,
};
const field = (key, type = "integer", required = true, currency = "MXN") => ({
  key,
  type,
  required,
  ...(type === "money" ? { currency } : {}),
});
const val = (source, fields = [], inputs = {}, opts = options) =>
  evaluateFormula(source, fields, inputs, opts);
const err = (fn, code, causeCode = null, usedOperations = undefined) =>
  assert.throws(
    fn,
    (e) =>
      e instanceof FormulaEvaluationError &&
      e.code === code &&
      e.causeCode === causeCode &&
      (usedOperations === undefined || e.usedOperations === usedOperations) &&
      typeof e.path === "string",
  );
const money = (amountMinor, currency = "MXN") => ({ amountMinor, currency });

test("AT-F08.04 exact arithmetic, precedence, signed values, comparison and deterministic JSON", () => {
  const r = val("0.1 + 0.2");
  assert.equal(r.value, "0.3");
  assert.equal(r.type.kind, "decimal");
  assert.equal(r.usedOperations, 3);
  assert.equal(val("-(2 + 3) * +4").value, -20);
  assert.equal(val("1 / 3").value, "0.333333");
  assert.equal(val("0.10 == 0.1").value, true);
  assert.equal(val("2 >= 2.0").value, true);
  assert.deepEqual(r, val("0.1 + 0.2"));
  assert.deepEqual(r, JSON.parse(JSON.stringify(r)));
  assert.ok(
    Object.isFrozen(r) &&
      Object.isFrozen(r.type) &&
      Object.isFrozen(r.explanation.inputsRead),
  );
});

test("AT-F08.04 currency-safe money operations, ties, ratio, SUM and ROUND", () => {
  const fs = [field("a", "money"), field("b", "money")];
  assert.deepEqual(
    val("$a + $b", fs, { a: money(10), b: money(20) }).value,
    money(30),
  );
  assert.deepEqual(val("$a * 0.5", fs, { a: money(5) }).value, money(2));
  assert.deepEqual(val("0.5 * $a", fs, { a: money(-7) }).value, money(-4));
  assert.deepEqual(val("$a / 2", fs, { a: money(7) }).value, money(4));
  assert.equal(
    val("$a / $b", fs, { a: money(1), b: money(3) }).value,
    "0.333333",
  );
  assert.deepEqual(
    val("SUM($a, -$b)", fs, { a: money(50), b: money(20) }).value,
    money(30),
  );
  assert.deepEqual(
    val("ROUND($a, 1)", fs, { a: money(125) }).value,
    money(120),
  );
  assert.equal(val("ROUND(1.245, 2)").value, "1.24");
  assert.equal(val("ROUND(-1.255, 2)").value, "-1.26");
  assert.equal(val("$a < $b", fs, { a: money(10), b: money(20) }).value, true);
  err(
    () =>
      val(
        "$a + $b",
        [field("a", "money"), field("b", "money", true, "USD")],
        {},
      ),
    "FORMULA_VALIDATION",
    "CURRENCY_MISMATCH",
  );
  err(() => val("$a", fs, { a: money(1, "USD") }), "INPUT_CURRENCY_MISMATCH");
});

test("AT-F08.04 lazy IF, exact branch trace and typed widening", () => {
  const fs = [field("flag", "boolean"), field("a"), field("b")];
  const r = val("IF($flag, $a, $b / 0)", fs, { flag: true, a: 7, b: 9 });
  assert.equal(r.value, "7");
  assert.equal(r.usedOperations, 3);
  assert.deepEqual(r.explanation, {
    inputsRead: ["a", "flag"],
    branches: [{ path: "ast", chosen: "then" }],
  });
  const other = val("IF($flag, 1 / 0, IF($flag, 6, 8))", fs, { flag: false });
  assert.equal(other.value, "8");
  assert.deepEqual(other.explanation.branches, [
    { path: "ast", chosen: "else" },
    { path: "ast.args.2", chosen: "else" },
  ]);
  err(
    () => val("IF($flag, 1, 1 / 0)", fs, { flag: false }),
    "NUMERIC_ERROR",
    "DIVISION_BY_ZERO",
    5,
  );
});

test("AT-F08.04 explicit null semantics, including nullable IF and typed null comparisons", () => {
  const fs = [
    field("a", "integer", false),
    field("b", "integer", false),
    field("flag", "boolean", false),
  ];
  for (const op of ["+", "-", "*", "/", "==", "!=", "<", "<=", ">", ">="]) {
    assert.equal(val("$a " + op + " $b", fs, { a: null, b: null }).value, null);
  }
  assert.equal(val("$a == null", fs, { a: null }).value, true);
  assert.equal(val("null != $a", fs, { a: 1 }).value, true);
  assert.equal(val("null == null").value, true);
  assert.equal(val("null != null").value, false);
  assert.equal(val("SUM($a, 4)", fs, { a: null }).value, null);
  assert.equal(val("ROUND($a, 2)", fs, { a: null }).value, null);
  assert.equal(val("-$a", fs, { a: null }).value, null);
  const r = val("IF($flag, 1 / 0, 2 / 0)", fs, { flag: null });
  assert.equal(r.value, null);
  assert.equal(r.usedOperations, 2);
  assert.equal(r.explanation.branches[0].chosen, "null");
  err(
    () => val("$a + (1 / 0)", fs, { a: null }),
    "NUMERIC_ERROR",
    "DIVISION_BY_ZERO",
  );
});

test("AT-F08.04 type validation for date, boolean, enum, text and Studio scalar values", () => {
  const fs = [
    field("date", "date"),
    field("other_date", "date"),
    field("state_key", "enum"),
    field("name", "text"),
    field("flag", "boolean"),
  ];
  assert.equal(
    val("$date < $other_date", fs, {
      date: "2024-02-29",
      other_date: "2024-03-01",
    }).value,
    true,
  );
  assert.equal(
    val('$state_key == "active"', fs, { state_key: "active" }).value,
    true,
  );
  assert.equal(
    val("IF($flag, $state_key, $name)", fs, {
      flag: true,
      state_key: "active",
      name: "Otro",
    }).type.kind,
    "text",
  );
  err(() => val("$date", fs, { date: "2025-02-29" }), "INVALID_INPUT");
  err(() => val("$flag", fs, { flag: "true" }), "INVALID_INPUT");
  err(() => val("$state_key", fs, { state_key: "INVALID" }), "INVALID_INPUT");
  err(() => val("$name", fs, { name: "x".repeat(2001) }), "INVALID_INPUT");
  err(() => val("$name", fs, { name: " " }), "INVALID_INPUT");
  const ds = [field("x", "decimal")];
  assert.equal(val("$x", ds, { x: "1.230000" }).value, "1.23");
  for (const x of [0.1, "1e2", "01", "1.1234567", "-0.00"])
    assert.throws(() => val("$x", ds, { x }), FormulaEvaluationError);
});

test("AT-F08.04 strict minimal input projection and no accessors, unknown or missing keys", () => {
  const fs = [field("x"), field("y", "integer", false)];
  for (const input of [
    {},
    { x: 1, y: 2 },
    Object.create({ x: 1 }),
    { x: 1, [Symbol()]: 2 },
  ])
    err(() => val("$x", fs, input), "INVALID_INPUT_SET");
  let called = false;
  const getter = {
    get x() {
      called = true;
      return 1;
    },
  };
  err(() => val("$x", fs, getter), "INVALID_INPUT_SET");
  assert.equal(called, false);
  err(() => val("$y", fs, {}), "INVALID_INPUT_SET");
  err(() => val("$x", fs, { x: null }), "REQUIRED_INPUT");
  err(() => val("$x", fs, { x: "1" }), "NUMERIC_ERROR", "INVALID_INTEGER");
  // Even a statically referenced unchosen branch requires a valid authorized projection.
  err(() => val("IF(true, 1, $x)", fs, {}), "INVALID_INPUT_SET");
  err(
    () => val("IF(true, 1, $x)", fs, { x: "1" }),
    "NUMERIC_ERROR",
    "INVALID_INTEGER",
  );
});

test("AT-F08.04 division by zero and overflow are safe typed errors, never values", () => {
  err(() => val("1 / 0"), "NUMERIC_ERROR", "DIVISION_BY_ZERO", 3);
  err(
    () => val("$x + 1", [field("x")], { x: Number.MAX_SAFE_INTEGER }),
    "NUMERIC_ERROR",
    "INTEGER_OVERFLOW",
    3,
  );
  err(
    () =>
      val("$x + $y", [field("x", "money"), field("y", "money")], {
        x: money(Number.MAX_SAFE_INTEGER),
        y: money(1),
      }),
    "NUMERIC_ERROR",
    "MONEY_OVERFLOW",
    3,
  );
  assert.throws(
    () => val("$x", [field("x")], { x: "secret-fixture" }),
    (e) =>
      !String(e).includes("secret-fixture") &&
      e instanceof FormulaEvaluationError,
  );
});

test("AT-F08.04 exact budget and version checks, no external functions or forged typed AST", () => {
  const opts = (maxOperations) => ({ policyVersion: 1, maxOperations });
  assert.equal(val("1 + 2", [], {}, opts(3)).usedOperations, 3);
  err(() => val("1 + 2", [], {}, opts(2)), "OPERATION_LIMIT", null, 2);
  assert.equal(val("IF(true, 1, 2 / 0)", [], {}, opts(3)).value, "1");
  for (const max of [0, -1, 1.5, 8193, Infinity])
    err(() => val("1", [], {}, opts(max)), "INVALID_BUDGET");
  err(
    () => val("1", [], {}, { policyVersion: 2, maxOperations: 1 }),
    "UNSUPPORTED_POLICY",
  );
  err(
    () =>
      val(
        "1",
        [],
        {},
        { policyVersion: 1, maxOperations: 1, rounding: "whatever" },
      ),
    "INVALID_OPTIONS",
  );
  const compiled = compileFormula("1 + 2", []);
  assert.deepEqual(
    evaluateFormulaAst(compiled.syntax, [], {}, options),
    val("1 + 2"),
  );
  assert.throws(
    () => evaluateFormulaAst(compiled.ast, [], {}, options),
    (e) => e.code === "FORMULA_VALIDATION",
  );
  assert.throws(
    () => val("FETCH(1)"),
    (e) => e.code === "FORMULA_VALIDATION",
  );
});

const scope = {
  institutionId: "00000000-0000-4000-8000-000000000001",
  entityId: "00000000-0000-4000-8000-000000000002",
  schemaRevision: 1,
  graphRevision: 1,
};
const def = (key, source, dependencies = []) => ({
  key,
  revision: 1,
  schemaRevision: 1,
  languageVersion: 1,
  precisionVersion: 1,
  source,
  dependencyVersions: dependencies.map((key) => ({ key, revision: 1 })),
});
const fs = [
  field("hours", "decimal"),
  field("rate", "money"),
  field("bonus", "money"),
  field("gross", "money"),
  field("net", "money"),
  field("units"),
  field("decimal_units", "decimal"),
];
const defs = [
  def("net", "$gross + $bonus", ["gross"]),
  def("gross", "$hours * $rate"),
  def("decimal_units", "$units * 2"),
];
const source = { hours: "2.50", rate: money(1001), bonus: money(50), units: 3 };

test("AT-F08.04 verified graph topological execution, versioned outputs and destination widening", () => {
  const g = compileFormulaGraph(scope, fs, defs);
  const r = evaluateFormulaGraph(g, scope, source, options);
  assert.deepEqual(
    r.results.map((x) => x.key),
    g.order,
  );
  assert.equal(
    r.results.find((x) => x.key === "gross").result.value.amountMinor,
    2502,
  );
  assert.equal(
    r.results.find((x) => x.key === "net").result.value.amountMinor,
    2552,
  );
  assert.equal(
    r.results.find((x) => x.key === "decimal_units").result.value,
    "6",
  );
  assert.deepEqual(
    r.results.find((x) => x.key === "net").result.explanation.inputsRead,
    ["bonus", "gross"],
  );
  assert.equal(r.usedOperations, 9);
  assert.ok(
    r.results.every((x) => x.revision === 1 && Object.isFrozen(x.result)),
  );
  assert.deepEqual(
    r,
    evaluateFormulaGraph(
      compileFormulaGraph(scope, [...fs].reverse(), [...defs].reverse()),
      scope,
      source,
      options,
    ),
  );
});
test("AT-F08.04 graph rejects stale or forged scopes and injected caches; shared budget is atomic", () => {
  const g = compileFormulaGraph(scope, fs, defs);
  err(
    () =>
      evaluateFormulaGraph(g, { ...scope, graphRevision: 2 }, source, options),
    "GRAPH_VALIDATION",
    "SCOPE_MISMATCH",
  );
  err(
    () =>
      evaluateFormulaGraph(
        JSON.parse(JSON.stringify(g)),
        scope,
        source,
        options,
      ),
    "GRAPH_VALIDATION",
    "UNVERIFIED_GRAPH",
  );
  err(
    () =>
      evaluateFormulaGraph(g, scope, { ...source, gross: money(999) }, options),
    "INVALID_INPUT_SET",
  );
  err(
    () =>
      evaluateFormulaGraph(g, scope, source, { ...options, maxOperations: 8 }),
    "OPERATION_LIMIT",
    null,
    8,
  );
  const broken = compileFormulaGraph(
    scope,
    [field("a", "decimal"), field("b", "decimal")],
    [def("a", "1.0"), def("b", "$a / 0", ["a"])],
  );
  err(
    () => evaluateFormulaGraph(broken, scope, {}, options),
    "NUMERIC_ERROR",
    "DIVISION_BY_ZERO",
    4,
  );
  assert.deepEqual(
    evaluateFormulaGraph(compileFormulaGraph(scope, [], []), scope, {}, options)
      .results,
    [],
  );
});

test("AT-F08.04 nullable and enum-to-text graph targets propagate without implicit coercion", () => {
  const fields = [
    field("optional", "integer", false),
    field("calc", "decimal", false),
    field("state_key", "enum"),
    field("label", "text"),
  ];
  const g = compileFormulaGraph(scope, fields, [
    def("calc", "$optional"),
    def("label", "$state_key"),
  ]);
  const r = evaluateFormulaGraph(
    g,
    scope,
    { optional: null, state_key: "active" },
    options,
  );
  assert.equal(r.results.find((x) => x.key === "calc").result.value, null);
  assert.equal(
    r.results.find((x) => x.key === "calc").result.type.kind,
    "decimal",
  );
  assert.equal(r.results.find((x) => x.key === "label").result.value, "active");
});
