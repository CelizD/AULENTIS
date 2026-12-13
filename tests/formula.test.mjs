import test from "node:test";
import assert from "node:assert/strict";
import {
  compileFormula,
  parseFormula,
  validateFormulaAst,
  FormulaValidationError,
  FORMULA_LIMITS,
  FORMULA_VERSION,
} from "@aulentis/domain/formula";
import { validateStudioSchema } from "@aulentis/domain/studio";

const fields = [
  { key: "hours", type: "decimal", required: true },
  { key: "units", type: "integer", required: false },
  { key: "rate", type: "money", currency: "MXN", required: true },
  { key: "bonus", type: "money", currency: "MXN", required: false },
  { key: "foreign_rate", type: "money", currency: "USD", required: true },
  { key: "approved", type: "boolean", required: true },
  { key: "eligible", type: "boolean", required: false },
  { key: "description", type: "text", required: true },
  { key: "category", type: "enum", required: true },
  { key: "starts_on", type: "date", required: true },
  { key: "ends_on", type: "date", required: false },
  { key: "room", type: "relation", required: true },
  { key: "invoice", type: "attachment", required: false },
];
const compile = (s, f = fields) => compileFormula(s, f);
const typed = (kind, nullable = false, currency) => ({
  kind,
  nullable,
  ...(currency ? { currency } : {}),
});
const literal = (value) => ({
  kind: "literal",
  literalType: "integer",
  value: String(value),
});
function rejects(fn, code) {
  assert.throws(
    fn,
    (e) =>
      e instanceof FormulaValidationError &&
      e.code === code &&
      typeof e.path === "string" &&
      (e.offset === null || Number.isInteger(e.offset)),
  );
}

test("AT-F08.01: parser precedence, grouping, associativity and exact numeric spellings", () => {
  assert.equal(FORMULA_VERSION, 1);
  assert.deepEqual(parseFormula("1 + 2 * 3"), {
    kind: "binary",
    op: "+",
    left: literal(1),
    right: { kind: "binary", op: "*", left: literal(2), right: literal(3) },
  });
  assert.deepEqual(parseFormula("(1 + 2) * 3").left.op, "+");
  assert.deepEqual(parseFormula("9 - 4 - 2").left.op, "-");
  assert.equal(parseFormula("-0.0100").operand.value, "0.0100");
  assert.deepEqual(compile("1.20 + -2").resultType, typed("decimal"));
  assert.deepEqual(compile("1 / 2").resultType, typed("decimal"));
  assert.deepEqual(compile("$units + 1").resultType, typed("integer", true));
  assert.deepEqual(
    compile('$description == "Texto con \\"comillas\\""').resultType,
    typed("boolean"),
  );
  assert.deepEqual(compile("1<2", []).references, []);
});

test("AT-F08.01: IF / SUM / ROUND infer every node, nullable and same-currency money", () => {
  const c = compile(
    "IF($approved, ROUND(SUM($hours * $rate, $bonus), 2), null)",
  );
  assert.deepEqual(c.resultType, typed("money", true, "MXN"));
  assert.deepEqual(c.references, ["approved", "bonus", "hours", "rate"]);
  assert.deepEqual(c.ast.args[0].inferredType, typed("boolean"));
  assert.deepEqual(
    c.ast.args[1].args[0].args[0].inferredType,
    typed("money", false, "MXN"),
  );
  assert.deepEqual(c.ast.args[2].inferredType, typed("null", true));
  assert.deepEqual(compile("$rate / $rate").resultType, typed("decimal"));
  assert.deepEqual(
    compile("2 * $rate").resultType,
    typed("money", false, "MXN"),
  );
  assert.deepEqual(compile("ROUND($hours, 6)").resultType, typed("decimal"));
  assert.deepEqual(
    compile("IF($eligible, 1, 2.25)").resultType,
    typed("decimal", true),
  );
  assert.deepEqual(
    compile("SUM(1,2.1,$units)").resultType,
    typed("decimal", true),
  );
  assert.deepEqual(
    compile("$starts_on <= $ends_on").resultType,
    typed("boolean", true),
  );
  assert.deepEqual(compile('$category == "demo"').resultType, typed("boolean"));
  assert.deepEqual(compile("$ends_on != null").resultType, typed("boolean"));
  assert.deepEqual(
    compile('IF(true, $category, "otro")').resultType,
    typed("text"),
  );
  assert.deepEqual(
    compile("IF(true,null,null)").resultType,
    typed("null", true),
  );
  assert(Object.isFrozen(c) && Object.isFrozen(c.ast.args[0].inferredType));
  assert(Object.isFrozen(c.syntax.args) && Object.isFrozen(c.references));
  assert.deepEqual(
    validateFormulaAst(JSON.parse(JSON.stringify(c.syntax)), fields),
    c,
  );
  // Metadata, even correct metadata, is not accepted as untrusted syntax.
  rejects(() => validateFormulaAst(c.ast, fields), "INVALID_PROPERTIES");
});

test("AT-F08.01: field visibility is the caller's Studio projection, never object access", () => {
  const schema = validateStudioSchema(
    {
      contractVersion: 1,
      entityId: "00000000-0000-4000-8000-000000000001",
      fields: [
        {
          key: "hours",
          label: "Horas",
          type: "decimal",
          required: true,
          precision: 10,
          scale: 2,
        },
        {
          key: "rate",
          label: "Tarifa",
          type: "money",
          required: true,
          currency: "MXN",
        },
        {
          key: "private_rate",
          label: "Privado",
          type: "money",
          required: true,
          currency: "MXN",
        },
      ],
    },
    { tenantId: "00000000-0000-4000-8000-000000000002" },
  );
  const allowed = new Set(["hours", "rate"]);
  const projected = schema.fields
    .filter((f) => allowed.has(f.key))
    .map(({ key, type, required, currency }) => ({
      key,
      type,
      required,
      ...(type === "money" ? { currency } : {}),
    }));
  assert.deepEqual(compile("$hours * $rate", projected).references, [
    "hours",
    "rate",
  ]);
  rejects(() => compile("$private_rate", projected), "UNKNOWN_REFERENCE");
  rejects(() => compile("$room"), "UNSUPPORTED_REFERENCE_TYPE");
  rejects(() => compile("$invoice"), "UNSUPPORTED_REFERENCE_TYPE");
  rejects(() => compile("$missing"), "UNKNOWN_REFERENCE");
  rejects(() => compile("$constructor"), "INVALID_REFERENCE");
  rejects(() => compile("$institution_id"), "INVALID_REFERENCE");
  rejects(() => compile("1", [...fields, fields[0]]), "DUPLICATE_FIELD");
  rejects(
    () =>
      compile("1", [
        { key: "bad", type: "money", required: true, currency: "EUR" },
      ]),
    "INVALID_FIELD",
  );
  rejects(
    () => compile("1", [{ key: "bad", type: "money", required: true }]),
    "INVALID_PROPERTIES",
  );
  rejects(
    () => compile("1", [{ key: "bad", type: "text", required: "yes" }]),
    "INVALID_FIELD",
  );
});

test("AT-F08.01: unknown functions, external access, forbidden syntax and malformed literals", () => {
  for (const s of [
    "NOW()",
    "fetch()",
    "eval(1)",
    "Math",
    "IMPORT(1)",
    "VLOOKUP(1)",
    "round(1,2)",
  ])
    rejects(() => compile(s), "UNKNOWN_IDENTIFIER");
  for (const s of [
    "=1+2",
    "$hours.value",
    "1%2",
    "1^2",
    "1;2",
    "1 && 2",
    "1[0]",
    "{1}",
    "1:2",
    "1 === 2",
    "1 | 2",
  ])
    rejects(() => compile(s), "INVALID_TOKEN");
  for (const s of ["", null, 42]) rejects(() => compile(s), "INVALID_SOURCE");
  for (const s of [
    "1 2",
    "1 ** 2",
    "01",
    "1 +",
    "SUM(1,)",
    "(1+2",
    "1 // 2",
    " ",
  ])
    rejects(() => compile(s), "UNEXPECTED_TOKEN");
  rejects(() => compile("1 < 2 < 3"), "CHAINED_COMPARISON");
  rejects(() => compile("1e3"), "UNKNOWN_IDENTIFIER");
  rejects(() => compile('"bad\\q"'), "INVALID_LITERAL");
  rejects(() => compile('"bad\\u0000"'), "INVALID_LITERAL");
  rejects(() => compile('"\\ud800"'), "INVALID_LITERAL");
  rejects(() => compile('"' + "x".repeat(257) + '"'), "INVALID_LITERAL");
  rejects(() => compile("1234567890123456"), "NUMERIC_LIMIT");
  rejects(() => compile("0.1234567"), "NUMERIC_LIMIT");
});

test("AT-F08.01: incompatible arithmetic, comparison, currency and function signatures", () => {
  for (const s of [
    "$rate + $foreign_rate",
    "$rate / $foreign_rate",
    "$rate == $foreign_rate",
    "SUM($rate,$foreign_rate)",
    "IF(true,$rate,$foreign_rate)",
  ])
    rejects(() => compile(s), "CURRENCY_MISMATCH");
  for (const s of [
    "$rate + 1",
    "1 / $rate",
    "$rate * $bonus",
    "$description + 1",
    "true + 1",
    "$description < $category",
    "$approved > true",
    "$hours == $description",
    "null + 1",
    "null < 2",
    "IF(1,2,3)",
    "IF(true,1,false)",
    "SUM(1,true)",
    "SUM($rate,1)",
    "SUM(null)",
    "ROUND(true,2)",
    "-false",
  ])
    rejects(() => compile(s), "TYPE_MISMATCH");
  for (const s of [
    "IF(true,1)",
    "IF(true,1,2,3)",
    "SUM()",
    "ROUND(1)",
    "ROUND(1,2,3)",
  ])
    rejects(() => compile(s), "INVALID_ARITY");
  for (const s of [
    "ROUND($hours,$units)",
    "ROUND($hours,-1)",
    "ROUND($hours,1.0)",
    "ROUND(1,7)",
    "ROUND($rate,3)",
  ])
    rejects(() => compile(s), "INVALID_ROUND_SCALE");
});

test("AT-F08.01: source, token, nesting, node, argument and catalog quotas are bounded", () => {
  rejects(() => compile(" ".repeat(FORMULA_LIMITS.source + 1)), "SOURCE_LIMIT");
  rejects(() => compile('"' + "é".repeat(2200) + '"'), "SOURCE_LIMIT");
  rejects(() => compile("1+".repeat(260) + "1"), "TOKEN_LIMIT");
  rejects(() => compile("(".repeat(24) + "1" + ")".repeat(24)), "DEPTH_LIMIT");
  rejects(() => compile("-".repeat(24) + "1"), "DEPTH_LIMIT");
  rejects(() => compile(Array(25).fill("1").join("+")), "DEPTH_LIMIT");
  assert.equal(
    compile("(".repeat(23) + "1" + ")".repeat(23)).resultType.kind,
    "integer",
  );
  rejects(
    () => compile("SUM(" + Array(17).fill("1").join(",") + ")"),
    "ARGUMENT_LIMIT",
  );
  // Balanced groups keep depth low but exceed total node budget.
  const group = "SUM(" + Array(16).fill("1").join(",") + ")";
  rejects(
    () => compile("SUM(" + Array(8).fill(group).join(",") + ")"),
    "NODE_LIMIT",
  );
  rejects(
    () =>
      compile(
        "1",
        Array.from({ length: 41 }, (_, i) => ({
          key: "f" + i,
          type: "integer",
          required: true,
        })),
      ),
    "INVALID_LIST",
  );
});

test("AT-F08.01: direct AST validator rejects forged nodes, cycles, sparse/accessor data and excessive depth", () => {
  rejects(
    () =>
      validateFormulaAst(
        { kind: "binary", op: "**", left: literal(1), right: literal(2) },
        fields,
      ),
    "UNKNOWN_OPERATOR",
  );
  rejects(
    () => validateFormulaAst({ kind: "call", name: "fetch", args: [] }, fields),
    "UNKNOWN_FUNCTION",
  );
  rejects(
    () => validateFormulaAst({ kind: "get", key: "hours" }, fields),
    "UNKNOWN_NODE",
  );
  rejects(
    () =>
      validateFormulaAst(
        { kind: "literal", literalType: "integer", value: 1 },
        fields,
      ),
    "INVALID_LITERAL",
  );
  rejects(
    () =>
      validateFormulaAst(
        { kind: "reference", key: "hours", tenantId: "other" },
        fields,
      ),
    "INVALID_PROPERTIES",
  );
  rejects(
    () =>
      validateFormulaAst(
        Object.create({ kind: "reference", key: "hours" }),
        fields,
      ),
    "INVALID_OBJECT",
  );
  const cycle = { kind: "unary", op: "+" };
  cycle.operand = cycle;
  rejects(() => validateFormulaAst(cycle, fields), "REPEATED_NODE");
  const shared = literal(1);
  rejects(
    () =>
      validateFormulaAst(
        { kind: "binary", op: "+", left: shared, right: shared },
        fields,
      ),
    "REPEATED_NODE",
  );
  let deep = literal(1);
  for (let i = 0; i < 24; i++) deep = { kind: "unary", op: "-", operand: deep };
  rejects(() => validateFormulaAst(deep, fields), "DEPTH_LIMIT");
  const huge = {
    kind: "call",
    name: "SUM",
    args: Array.from({ length: 8 }, () => ({
      kind: "call",
      name: "SUM",
      args: Array.from({ length: 16 }, () => literal(1)),
    })),
  };
  rejects(() => validateFormulaAst(huge, fields), "NODE_LIMIT");
  rejects(
    () =>
      validateFormulaAst(
        { kind: "call", name: "SUM", args: new Array(1) },
        fields,
      ),
    "INVALID_LIST",
  );
  let invoked = false;
  const accessor = {
    kind: "literal",
    literalType: "integer",
    get value() {
      invoked = true;
      return "1";
    },
  };
  rejects(() => validateFormulaAst(accessor, fields), "INVALID_PROPERTIES");
  const badFields = [
    {
      get type() {
        invoked = true;
        return "integer";
      },
      key: "x",
      required: true,
    },
  ];
  rejects(
    () => validateFormulaAst(literal(1), badFields),
    "INVALID_PROPERTIES",
  );
  const weird = [literal(1)];
  Object.setPrototypeOf(weird, {
    map() {
      invoked = true;
    },
  });
  rejects(
    () =>
      validateFormulaAst({ kind: "call", name: "SUM", args: weird }, fields),
    "INVALID_LIST",
  );
  assert.equal(invoked, false);
  assert.equal(compile("2 / 0").resultType.kind, "decimal"); // type check only; F08.04 evaluates.
  const e = () => compile("$very_private_name");
  assert.throws(
    e,
    (err) =>
      err instanceof FormulaValidationError &&
      !err.message.includes("very_private"),
  );
});
