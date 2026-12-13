// F08.01 — deterministic syntax and type validation only. No evaluation or I/O.
export const FORMULA_VERSION = 1;
export const FORMULA_LIMITS = Object.freeze({
  source: 4096,
  tokens: 512,
  nodes: 128,
  depth: 24,
  args: 16,
  fields: 40,
  text: 256,
  precision: 15,
  scale: 6,
});
const KEY = /^[a-z][a-z0-9_]{0,63}$/;
const INTEGER = /^(?:0|[1-9][0-9]*)$/;
const DECIMAL = /^(?:0|[1-9][0-9]*)\.[0-9]+$/;
const NUMERIC = new Set(["integer", "decimal"]);
const FIELD_TYPES = new Set([
  "integer",
  "decimal",
  "money",
  "text",
  "boolean",
  "date",
  "enum",
  "relation",
  "attachment",
]);
const FUNCTIONS = new Set(["IF", "SUM", "ROUND"]);
const CURRENCIES = new Set(["MXN", "USD"]);
const PRECEDENCE = new Map([
  ["==", 1],
  ["!=", 1],
  ["<", 1],
  ["<=", 1],
  [">", 1],
  [">=", 1],
  ["+", 2],
  ["-", 2],
  ["*", 3],
  ["/", 3],
]);
const compare = new Set(["==", "!=", "<", "<=", ">", ">="]);
const reservedKeys = new Set([
  "constructor",
  "prototype",
  "__proto__",
  "tenant_id",
  "tenantid",
  "institution_id",
  "institutionid",
  "campus_id",
  "campusid",
  "app_id",
  "appid",
  "entity_id",
  "entityid",
  "schema_version",
  "schemaversion",
  "schema_version_id",
  "revision",
  "created_at",
  "createdat",
  "updated_at",
  "updatedat",
  "deleted_at",
  "deletedat",
  "created_by",
  "updated_by",
  "deleted_by",
  "status",
  "step",
  "id",
]);
export class FormulaValidationError extends Error {
  constructor(code, path, offset = null) {
    super(code + " at " + path);
    this.name = "FormulaValidationError";
    this.code = code;
    this.path = path;
    this.offset = offset;
  }
}
function fail(code, path, offset = null) {
  throw new FormulaValidationError(code, path, offset);
}
function validKey(key) {
  return typeof key === "string" && KEY.test(key) && !reservedKeys.has(key);
}
function exactObject(value, keys, path) {
  if (
    !value ||
    typeof value !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    fail("INVALID_OBJECT", path);
  const actual = Reflect.ownKeys(value);
  if (
    actual.length !== keys.length ||
    actual.some(
      (k) =>
        !keys.includes(k) ||
        !Object.hasOwn(Object.getOwnPropertyDescriptor(value, k), "value"),
    )
  )
    fail("INVALID_PROPERTIES", path);
  return value;
}
function readKind(value, path) {
  if (
    !value ||
    typeof value !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    fail("INVALID_OBJECT", path);
  const descriptor = Object.getOwnPropertyDescriptor(value, "kind");
  if (
    !descriptor ||
    !Object.hasOwn(descriptor, "value") ||
    typeof descriptor.value !== "string"
  )
    fail("INVALID_NODE", path);
  return descriptor.value;
}
function boundedArray(value, min, max, path) {
  if (
    !Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Array.prototype ||
    value.length < min ||
    value.length > max ||
    Reflect.ownKeys(value).length !== value.length + 1
  )
    fail("INVALID_LIST", path);
  for (let i = 0; i < value.length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !Object.hasOwn(d, "value")) fail("INVALID_LIST", path);
  }
  return value;
}
function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}
function numericLiteral(value, kind, path, offset = null) {
  if (typeof value !== "string") fail("INVALID_LITERAL", path, offset);
  if (value.length > FORMULA_LIMITS.precision + 1)
    fail("NUMERIC_LIMIT", path, offset);
  if (!(kind === "integer" ? INTEGER : DECIMAL).test(value))
    fail("INVALID_LITERAL", path, offset);
  const [whole, fraction = ""] = value.split(".");
  if (
    whole.length + fraction.length > FORMULA_LIMITS.precision ||
    fraction.length > FORMULA_LIMITS.scale
  )
    fail("NUMERIC_LIMIT", path, offset);
  return value;
}
function textLiteral(value, path, offset = null) {
  if (
    typeof value !== "string" ||
    value.length > FORMULA_LIMITS.text ||
    !value.isWellFormed() ||
    /[\p{Cc}]/u.test(value)
  )
    fail("INVALID_LITERAL", path, offset);
  return value;
}

function lex(source) {
  if (typeof source !== "string" || !source.length)
    fail("INVALID_SOURCE", "source", 0);
  if (
    source.length > FORMULA_LIMITS.source ||
    new TextEncoder().encode(source).length > FORMULA_LIMITS.source
  )
    fail("SOURCE_LIMIT", "source", 0);
  const tokens = [];
  let i = 0;
  function push(kind, value, offset) {
    if (tokens.length >= FORMULA_LIMITS.tokens)
      fail("TOKEN_LIMIT", "source", offset);
    tokens.push({ kind, value, offset });
  }
  while (i < source.length) {
    const start = i,
      rest = source.slice(i);
    const ws = /^[ \t\r\n]+/.exec(rest);
    if (ws) {
      i += ws[0].length;
      continue;
    }
    const field = /^\$([a-z][a-z0-9_]*)/.exec(rest);
    if (field) {
      if (!validKey(field[1])) fail("INVALID_REFERENCE", "source", i);
      push("reference", field[1], i);
      i += field[0].length;
      continue;
    }
    if (rest[0] === '"') {
      const quoted =
        /^"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/.exec(
          rest,
        );
      if (!quoted) fail("INVALID_LITERAL", "source", i);
      const value = textLiteral(JSON.parse(quoted[0]), "source", i);
      push("text", value, i);
      i += quoted[0].length;
      continue;
    }
    const number = /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?/.exec(rest);
    if (number) {
      const value = number[0],
        kind = value.includes(".") ? "decimal" : "integer";
      numericLiteral(value, kind, "source", i);
      push(kind, value, i);
      i += value.length;
      continue;
    }
    const name = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest);
    if (name) {
      const v = name[0];
      i += v.length;
      if (v === "true" || v === "false") push("boolean", v === "true", start);
      else if (v === "null") push("null", null, start);
      else if (FUNCTIONS.has(v)) push("function", v, start);
      else fail("UNKNOWN_IDENTIFIER", "source", start);
      continue;
    }
    const op = /^(?:==|!=|<=|>=|[+*/<>-])/.exec(rest);
    if (op) {
      push("operator", op[0], i);
      i += op[0].length;
      continue;
    }
    if (["(", ")", ","].includes(rest[0])) {
      push(rest[0], rest[0], i);
      i++;
      continue;
    }
    fail("INVALID_TOKEN", "source", i);
  }
  tokens.push({ kind: "eof", value: null, offset: i });
  return tokens;
}

/** Parse untrusted source to canonical syntax (no evaluation, no field lookups). */
export function parseFormula(source) {
  const tokens = lex(source);
  let cursor = 0,
    nodes = 0;
  const peek = () => tokens[cursor];
  function take(kind) {
    const token = peek();
    if (token.kind !== kind) fail("UNEXPECTED_TOKEN", "source", token.offset);
    cursor++;
    return token;
  }
  function node(n, offset) {
    if (++nodes > FORMULA_LIMITS.nodes) fail("NODE_LIMIT", "source", offset);
    return n;
  }
  function depth(n) {
    if (n > FORMULA_LIMITS.depth) fail("DEPTH_LIMIT", "source", peek().offset);
  }
  function prefix(n) {
    depth(n);
    const t = peek();
    if (t.kind === "operator" && (t.value === "+" || t.value === "-")) {
      cursor++;
      return node(
        { kind: "unary", op: t.value, operand: prefix(n + 1) },
        t.offset,
      );
    }
    if (t.kind === "(") {
      cursor++;
      const a = expression(1, n + 1);
      take(")");
      return a;
    }
    if (t.kind === "function") {
      cursor++;
      take("(");
      const args = [];
      if (peek().kind !== ")") {
        for (;;) {
          if (args.length >= FORMULA_LIMITS.args)
            fail("ARGUMENT_LIMIT", "source", peek().offset);
          args.push(expression(1, n + 1));
          if (peek().kind !== ",") break;
          cursor++;
        }
      }
      take(")");
      return node({ kind: "call", name: t.value, args }, t.offset);
    }
    if (t.kind === "reference") {
      cursor++;
      return node({ kind: "reference", key: t.value }, t.offset);
    }
    if (["integer", "decimal", "text", "boolean", "null"].includes(t.kind)) {
      cursor++;
      return node(
        { kind: "literal", literalType: t.kind, value: t.value },
        t.offset,
      );
    }
    fail("UNEXPECTED_TOKEN", "source", t.offset);
  }
  function expression(min, n) {
    depth(n);
    let left = prefix(n),
      compared = false;
    while (peek().kind === "operator") {
      const t = peek(),
        prec = PRECEDENCE.get(t.value);
      if (!prec || prec < min) break;
      if (compare.has(t.value)) {
        if (compared) fail("CHAINED_COMPARISON", "source", t.offset);
        compared = true;
      }
      cursor++;
      const right = expression(prec + 1, n + 1);
      left = node({ kind: "binary", op: t.value, left, right }, t.offset);
    }
    return left;
  }
  const ast = expression(1, 1);
  take("eof");
  // Flat left-associative chains can produce a deep AST without deep parser recursion.
  const stack = [[ast, 1]];
  while (stack.length) {
    const [n, d] = stack.pop();
    if (d > FORMULA_LIMITS.depth) fail("DEPTH_LIMIT", "source");
    if (n.kind === "binary") stack.push([n.left, d + 1], [n.right, d + 1]);
    else if (n.kind === "unary") stack.push([n.operand, d + 1]);
    else if (n.kind === "call") for (const a of n.args) stack.push([a, d + 1]);
  }
  return freeze(ast);
}
const type = (kind, nullable = false, currency) => ({
  kind,
  nullable,
  ...(currency === undefined ? {} : { currency }),
});
const numeric = (t) => NUMERIC.has(t.kind);
const monetary = (t) => t.kind === "money";
function currencyCheck(a, b, path) {
  if (monetary(a) && monetary(b) && a.currency !== b.currency)
    fail("CURRENCY_MISMATCH", path);
}
function unified(a, b, path) {
  if (a.kind === "null") return type(b.kind, true, b.currency);
  if (b.kind === "null") return type(a.kind, true, a.currency);
  const nullable = a.nullable || b.nullable;
  if (a.kind === b.kind) {
    currencyCheck(a, b, path);
    return type(a.kind, nullable, a.currency);
  }
  if (numeric(a) && numeric(b)) return type("decimal", nullable);
  // Enum values are Studio keys; branching to arbitrary text widens to text.
  if (["text", "enum"].includes(a.kind) && ["text", "enum"].includes(b.kind))
    return type("text", nullable);
  fail("TYPE_MISMATCH", path);
}
function binary(op, a, b, path) {
  const nullable = a.nullable || b.nullable;
  if (compare.has(op)) {
    const equality = op === "==" || op === "!=";
    if (a.kind === "null" || b.kind === "null") {
      if (!equality) fail("TYPE_MISMATCH", path);
      return type("boolean");
    }
    const t = unified(a, b, path);
    if (!equality && !["integer", "decimal", "money", "date"].includes(t.kind))
      fail("TYPE_MISMATCH", path);
    return type("boolean", nullable);
  }
  if (numeric(a) && numeric(b))
    return type(
      op === "/" || a.kind === "decimal" || b.kind === "decimal"
        ? "decimal"
        : "integer",
      nullable,
    );
  if (monetary(a) && monetary(b)) {
    currencyCheck(a, b, path);
    if (op === "+" || op === "-") return type("money", nullable, a.currency);
    if (op === "/") return type("decimal", nullable);
  }
  if (monetary(a) && numeric(b) && (op === "*" || op === "/"))
    return type("money", nullable, a.currency);
  if (numeric(a) && monetary(b) && op === "*")
    return type("money", nullable, b.currency);
  fail("TYPE_MISMATCH", path);
}
function catalog(fields) {
  const map = new Map();
  for (const [i, f] of boundedArray(
    fields,
    0,
    FORMULA_LIMITS.fields,
    "fields",
  ).entries()) {
    const path = "fields." + i;
    // Field projection is caller-provided trusted scope, not a full Studio schema.
    const kind = Object.getOwnPropertyDescriptor(f ?? {}, "type")?.value;
    exactObject(
      f,
      kind === "money"
        ? ["key", "type", "required", "currency"]
        : ["key", "type", "required"],
      path,
    );
    if (
      !validKey(f.key) ||
      !FIELD_TYPES.has(f.type) ||
      typeof f.required !== "boolean"
    )
      fail("INVALID_FIELD", path);
    if (f.type === "money" && !CURRENCIES.has(f.currency))
      fail("INVALID_FIELD", path);
    if (map.has(f.key)) fail("DUPLICATE_FIELD", path);
    map.set(
      f.key,
      type(f.type, !f.required, f.type === "money" ? f.currency : undefined),
    );
  }
  return map;
}
function callType(name, args, path) {
  const types = args.map((a) => a.typed.inferredType);
  if (name === "IF") {
    if (args.length !== 3) fail("INVALID_ARITY", path);
    if (types[0].kind !== "boolean") fail("TYPE_MISMATCH", path + ".args.0");
    const t = unified(types[1], types[2], path);
    return type(t.kind, t.nullable || types[0].nullable, t.currency);
  }
  if (name === "SUM") {
    if (args.length < 1) fail("INVALID_ARITY", path);
    let t = types[0];
    if (!numeric(t) && !monetary(t)) fail("TYPE_MISMATCH", path + ".args.0");
    for (let i = 1; i < types.length; i++) {
      if (!numeric(types[i]) && !monetary(types[i]))
        fail("TYPE_MISMATCH", path + ".args." + i);
      t = unified(t, types[i], path);
    }
    return t;
  }
  if (name === "ROUND") {
    if (args.length !== 2) fail("INVALID_ARITY", path);
    if (!numeric(types[0]) && !monetary(types[0]))
      fail("TYPE_MISMATCH", path + ".args.0");
    const digits = args[1].raw;
    const max = monetary(types[0]) ? 2 : FORMULA_LIMITS.scale;
    if (
      digits.kind !== "literal" ||
      digits.literalType !== "integer" ||
      Number(digits.value) > max
    )
      fail("INVALID_ROUND_SCALE", path + ".args.1");
    return types[0];
  }
  fail("UNKNOWN_FUNCTION", path);
}

/**
 * Validate JSON syntax at trust boundary and infer every node's type.
 * The caller must project only allowed fields from the authorized, versioned Studio
 * schema. No object properties on records, I/O, or session/tenant discovery.
 */
export function validateFormulaAst(input, fields) {
  const scope = catalog(fields),
    refs = new Set(),
    seen = new Set();
  let count = 0;
  function visit(value, path, depth) {
    if (depth > FORMULA_LIMITS.depth) fail("DEPTH_LIMIT", path);
    if (++count > FORMULA_LIMITS.nodes) fail("NODE_LIMIT", path);
    const kind = readKind(value, path);
    if (seen.has(value)) fail("REPEATED_NODE", path);
    seen.add(value);
    let raw, typed, inferredType;
    if (kind === "literal") {
      exactObject(value, ["kind", "literalType", "value"], path);
      const k = value.literalType;
      if (NUMERIC.has(k)) numericLiteral(value.value, k, path);
      else if (k === "text") textLiteral(value.value, path);
      else if (k === "boolean") {
        if (typeof value.value !== "boolean") fail("INVALID_LITERAL", path);
      } else if (k === "null") {
        if (value.value !== null) fail("INVALID_LITERAL", path);
      } else fail("INVALID_LITERAL", path);
      raw = { kind, literalType: k, value: value.value };
      inferredType = type(k, k === "null");
      typed = raw;
    } else if (kind === "reference") {
      exactObject(value, ["kind", "key"], path);
      if (!validKey(value.key) || !scope.has(value.key))
        fail("UNKNOWN_REFERENCE", path);
      inferredType = scope.get(value.key);
      if (["relation", "attachment"].includes(inferredType.kind))
        fail("UNSUPPORTED_REFERENCE_TYPE", path);
      refs.add(value.key);
      raw = { kind, key: value.key };
      typed = raw;
    } else if (kind === "unary") {
      exactObject(value, ["kind", "op", "operand"], path);
      if (!["+", "-"].includes(value.op)) fail("UNKNOWN_OPERATOR", path);
      const a = visit(value.operand, path + ".operand", depth + 1);
      inferredType = a.typed.inferredType;
      if (!numeric(inferredType) && !monetary(inferredType))
        fail("TYPE_MISMATCH", path);
      raw = { kind, op: value.op, operand: a.raw };
      typed = { ...raw, operand: a.typed };
    } else if (kind === "binary") {
      exactObject(value, ["kind", "op", "left", "right"], path);
      if (!PRECEDENCE.has(value.op)) fail("UNKNOWN_OPERATOR", path);
      const a = visit(value.left, path + ".left", depth + 1),
        b = visit(value.right, path + ".right", depth + 1);
      inferredType = binary(
        value.op,
        a.typed.inferredType,
        b.typed.inferredType,
        path,
      );
      raw = { kind, op: value.op, left: a.raw, right: b.raw };
      typed = { ...raw, left: a.typed, right: b.typed };
    } else if (kind === "call") {
      exactObject(value, ["kind", "name", "args"], path);
      if (!FUNCTIONS.has(value.name)) fail("UNKNOWN_FUNCTION", path);
      const args = boundedArray(
        value.args,
        0,
        FORMULA_LIMITS.args,
        path + ".args",
      ).map((a, i) => visit(a, path + ".args." + i, depth + 1));
      inferredType = callType(value.name, args, path);
      raw = { kind, name: value.name, args: args.map((a) => a.raw) };
      typed = { ...raw, args: args.map((a) => a.typed) };
    } else fail("UNKNOWN_NODE", path);
    return { raw, typed: { ...typed, inferredType: { ...inferredType } } };
  }
  const r = visit(input, "ast", 1);
  return freeze({
    version: FORMULA_VERSION,
    syntax: r.raw,
    ast: r.typed,
    resultType: r.typed.inferredType,
    references: [...refs].sort(),
  });
}
export function compileFormula(source, fields) {
  return validateFormulaAst(parseFormula(source), fields);
}
