// F08.02 — pure, bounded exact arithmetic; JSON-safe values, BigInt internals.
// No evaluation of formulas, implicit rounding, exchange rates, persistence or I/O.
export const PRECISION_VERSION = 1;
export const PRECISION_LIMITS = Object.freeze({
  decimalDigits: 30,
  decimalScale: 12,
  formulaRoundScale: 6,
  moneyScale: 2,
  maxMoneyMinor: "9007199254740991",
  sumOperands: 16,
  studioPrecision: 15,
  studioScale: 6,
});
const MAX_MINOR = BigInt(PRECISION_LIMITS.maxMoneyMinor);
const CURRENCIES = new Set(["MXN", "USD"]);
const MODES = new Set(["exact", "half_even", "half_away"]);
const SIGNED_INTEGER = /^(?:0|-?[1-9][0-9]*)$/;
const DECIMAL_INPUT = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?$/;

export class NumericDomainError extends Error {
  constructor(code, path) {
    // Codes and fixed paths only; never include amounts, input or currency values.
    super(code + " at " + path);
    this.name = "NumericDomainError";
    this.code = code;
    this.path = path;
  }
}
function fail(code, path) {
  throw new NumericDomainError(code, path);
}
function exactObject(value, keys, code, path) {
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
function countDigits(n) {
  return (n < 0n ? -n : n).toString().length;
}
function ten(n) {
  // Internal exponents are bounded by the public precision/scale checks.
  if (!Number.isInteger(n) || n < 0 || n > PRECISION_LIMITS.decimalScale * 2)
    fail("DECIMAL_SCALE", "internal");
  return 10n ** BigInt(n);
}
function boundedScale(value, max, path, code = "DECIMAL_SCALE") {
  if (!Number.isInteger(value) || value < 0 || value > max) fail(code, path);
  return value === 0 ? 0 : value;
}
function currency(value, path) {
  if (!CURRENCIES.has(value)) fail("INVALID_CURRENCY", path);
  return value;
}
function sameCurrency(a, b) {
  if (a.currency !== b.currency) fail("CURRENCY_MISMATCH", "currency");
}
function canonicalDecimal(coefficient, scale, path = "result") {
  if (coefficient === 0n) scale = 0;
  while (scale > 0 && coefficient % 10n === 0n) {
    coefficient /= 10n;
    scale--;
  }
  if (scale > PRECISION_LIMITS.decimalScale) fail("DECIMAL_SCALE", path);
  if (countDigits(coefficient) > PRECISION_LIMITS.decimalDigits)
    fail("DECIMAL_PRECISION", path);
  return Object.freeze({
    kind: "decimal",
    coefficient: coefficient.toString(),
    scale,
  });
}
function readDecimal(value, path) {
  const v = exactObject(
    value,
    ["kind", "coefficient", "scale"],
    "INVALID_DECIMAL",
    path,
  );
  if (v.kind !== "decimal" || typeof v.coefficient !== "string")
    fail("INVALID_DECIMAL", path);
  if (v.coefficient.length > PRECISION_LIMITS.decimalDigits + 1)
    fail("DECIMAL_PRECISION", path);
  if (!SIGNED_INTEGER.test(v.coefficient)) fail("INVALID_DECIMAL", path);
  const scale = boundedScale(v.scale, PRECISION_LIMITS.decimalScale, path);
  const coefficient = BigInt(v.coefficient);
  if (countDigits(coefficient) > PRECISION_LIMITS.decimalDigits)
    fail("DECIMAL_PRECISION", path);
  if (scale > 0 && coefficient % 10n === 0n) fail("INVALID_DECIMAL", path);
  return { coefficient, scale };
}
function parseParts(
  value,
  path,
  maxScale = PRECISION_LIMITS.decimalScale,
  maxDigits = PRECISION_LIMITS.decimalDigits,
) {
  if (typeof value !== "string") fail("INVALID_DECIMAL", path);
  if (value.length > maxDigits + 2) fail("DECIMAL_PRECISION", path);
  const m = DECIMAL_INPUT.exec(value);
  if (!m) fail("INVALID_DECIMAL", path);
  const [, sign, whole, fraction = ""] = m;
  if (fraction.length > maxScale) fail("DECIMAL_SCALE", path);
  if (whole.length + fraction.length > maxDigits)
    fail("DECIMAL_PRECISION", path);
  const coefficient = BigInt(sign + whole + fraction);
  return { coefficient, scale: fraction.length };
}
export function parseDecimal(value) {
  const p = parseParts(value, "decimal");
  return canonicalDecimal(p.coefficient, p.scale);
}
function formatParts(coefficient, scale) {
  const negative = coefficient < 0n;
  const digits = (negative ? -coefficient : coefficient)
    .toString()
    .padStart(scale + 1, "0");
  const text = scale
    ? digits.slice(0, -scale) + "." + digits.slice(-scale)
    : digits;
  return (negative ? "-" : "") + text;
}
export function decimalToString(value) {
  const a = readDecimal(value, "decimal");
  return formatParts(a.coefficient, a.scale);
}
export function decimalFromInteger(value) {
  if (typeof value !== "number" || !Number.isSafeInteger(value))
    fail("INVALID_INTEGER", "integer");
  return canonicalDecimal(BigInt(value), 0);
}
export function decimalToInteger(value) {
  const a = readDecimal(value, "decimal");
  if (a.scale !== 0) fail("INEXACT_RESULT", "integer");
  if (a.coefficient > MAX_MINOR || a.coefficient < -MAX_MINOR)
    fail("INTEGER_OVERFLOW", "integer");
  return Number(a.coefficient);
}
function studioConfig(precision, scale) {
  if (
    !Number.isInteger(precision) ||
    precision < 1 ||
    precision > PRECISION_LIMITS.studioPrecision ||
    !Number.isInteger(scale) ||
    scale < 0 ||
    scale > Math.min(precision, PRECISION_LIMITS.studioScale)
  )
    fail("INVALID_STUDIO_PRECISION", "destination");
}
export function decimalToStudio(value, precision, scale) {
  studioConfig(precision, scale);
  const a = readDecimal(value, "decimal");
  if (a.scale > scale) fail("INEXACT_RESULT", "destination");
  const coefficient = a.coefficient * ten(scale - a.scale);
  const whole = (coefficient < 0n ? -coefficient : coefficient) / ten(scale);
  if (whole !== 0n && countDigits(whole) > precision - scale)
    fail("DECIMAL_PRECISION", "destination");
  return formatParts(coefficient, scale);
}
export function decimalFromStudio(value, precision, scale) {
  studioConfig(precision, scale);
  const a = parseDecimal(value);
  // Persisted Studio values must have the schema's exact scale (including zeroes).
  if (decimalToStudio(a, precision, scale) !== value)
    fail("INVALID_DECIMAL", "studio");
  return a;
}

export function roundingPolicy(scale, mode) {
  const s = boundedScale(
    scale,
    PRECISION_LIMITS.decimalScale,
    "policy",
    "INVALID_POLICY",
  );
  if (!MODES.has(mode)) fail("INVALID_POLICY", "policy");
  return Object.freeze({ version: PRECISION_VERSION, scale: s, mode });
}
function readPolicy(
  input,
  maxScale = PRECISION_LIMITS.decimalScale,
  exactScale = null,
) {
  const p = exactObject(
    input,
    ["version", "scale", "mode"],
    "INVALID_POLICY",
    "policy",
  );
  if (p.version !== PRECISION_VERSION || !MODES.has(p.mode))
    fail("INVALID_POLICY", "policy");
  const scale = boundedScale(p.scale, maxScale, "policy", "INVALID_POLICY");
  if (exactScale !== null && scale !== exactScale)
    fail("INVALID_POLICY", "policy");
  return { scale, mode: p.mode };
}
// Technical sandbox proposal; callers explicitly select the versioned policy.
// The production financial/domain owner must approve rules before activation.
export const SANDBOX_PRECISION_POLICY_V1 = Object.freeze({
  version: PRECISION_VERSION,
  decimalDivision: roundingPolicy(
    PRECISION_LIMITS.formulaRoundScale,
    "half_even",
  ),
  moneyCalculation: roundingPolicy(PRECISION_LIMITS.moneyScale, "half_even"),
  roundMode: "half_even",
});

function roundedQuotient(n, d, mode, path) {
  if (d === 0n) fail("DIVISION_BY_ZERO", path);
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const q = n / d,
    r = n % d;
  if (r === 0n) return q;
  if (mode === "exact") fail("INEXACT_RESULT", path);
  const twice = (r < 0n ? -r : r) * 2n;
  const increment =
    twice > d || (twice === d && (mode === "half_away" || q % 2n !== 0n));
  return increment ? q + (n < 0n ? -1n : 1n) : q;
}
function scaled(a, policy, path) {
  if (a.scale <= policy.scale)
    return a.coefficient * ten(policy.scale - a.scale);
  return roundedQuotient(
    a.coefficient,
    ten(a.scale - policy.scale),
    policy.mode,
    path,
  );
}
function divideParts(a, b, policy, path) {
  if (b.coefficient === 0n) fail("DIVISION_BY_ZERO", path);
  const shift = policy.scale + b.scale - a.scale;
  const n = shift >= 0 ? a.coefficient * ten(shift) : a.coefficient;
  const d = shift < 0 ? b.coefficient * ten(-shift) : b.coefficient;
  return roundedQuotient(n, d, policy.mode, path);
}
function aligned(a, b) {
  const scale = Math.max(a.scale, b.scale);
  return {
    left: a.coefficient * ten(scale - a.scale),
    right: b.coefficient * ten(scale - b.scale),
    scale,
  };
}
function order(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
export function decimalAdd(a, b) {
  const p = aligned(readDecimal(a, "left"), readDecimal(b, "right"));
  return canonicalDecimal(p.left + p.right, p.scale);
}
export function decimalSubtract(a, b) {
  const p = aligned(readDecimal(a, "left"), readDecimal(b, "right"));
  return canonicalDecimal(p.left - p.right, p.scale);
}
export function decimalMultiply(a, b) {
  const l = readDecimal(a, "left"),
    r = readDecimal(b, "right");
  return canonicalDecimal(l.coefficient * r.coefficient, l.scale + r.scale);
}
export function decimalDivide(a, b, policy) {
  const l = readDecimal(a, "left"),
    r = readDecimal(b, "right"),
    p = readPolicy(policy);
  return canonicalDecimal(divideParts(l, r, p, "division"), p.scale);
}
export function decimalRound(value, policy) {
  const a = readDecimal(value, "decimal"),
    p = readPolicy(policy);
  return canonicalDecimal(scaled(a, p, "round"), p.scale);
}
export function decimalNegate(value) {
  const a = readDecimal(value, "decimal");
  return canonicalDecimal(-a.coefficient, a.scale);
}
export function decimalCompare(a, b) {
  const p = aligned(readDecimal(a, "left"), readDecimal(b, "right"));
  return order(p.left, p.right);
}
function boundedOperands(items) {
  if (
    !Array.isArray(items) ||
    Object.getPrototypeOf(items) !== Array.prototype ||
    items.length < 1 ||
    items.length > PRECISION_LIMITS.sumOperands ||
    Reflect.ownKeys(items).length !== items.length + 1
  )
    fail("INVALID_OPERANDS", "items");
  for (let i = 0; i < items.length; i++) {
    const d = Object.getOwnPropertyDescriptor(items, String(i));
    if (!d || !Object.hasOwn(d, "value")) fail("INVALID_OPERANDS", "items");
  }
  return items;
}
export function decimalSum(values) {
  const items = boundedOperands(values).map((value, i) =>
    readDecimal(value, "items." + i),
  );
  const scale = Math.max(...items.map((a) => a.scale));
  const coefficient = items.reduce(
    (sum, a) => sum + a.coefficient * ten(scale - a.scale),
    0n,
  );
  return canonicalDecimal(coefficient, scale);
}

function canonicalMoney(minor, code, path = "result") {
  currency(code, path);
  if (minor > MAX_MINOR || minor < -MAX_MINOR) fail("MONEY_OVERFLOW", path);
  return Object.freeze({
    kind: "money",
    currency: code,
    amountMinor: minor.toString(),
  });
}
function parseMinor(value, path) {
  if (typeof value !== "string") fail("INVALID_MONEY", path);
  if (value.length > PRECISION_LIMITS.maxMoneyMinor.length + 1)
    fail("MONEY_OVERFLOW", path);
  if (!SIGNED_INTEGER.test(value)) fail("INVALID_MONEY", path);
  const minor = BigInt(value);
  if (minor > MAX_MINOR || minor < -MAX_MINOR) fail("MONEY_OVERFLOW", path);
  return minor;
}
function readMoney(value, path) {
  const m = exactObject(
    value,
    ["kind", "currency", "amountMinor"],
    "INVALID_MONEY",
    path,
  );
  if (m.kind !== "money") fail("INVALID_MONEY", path);
  return {
    currency: currency(m.currency, path),
    minor: parseMinor(m.amountMinor, path),
  };
}
export function moneyFromMinor(amountMinor, code) {
  return canonicalMoney(
    parseMinor(amountMinor, "minor"),
    currency(code, "currency"),
  );
}
export function moneyFromMajor(amount, code) {
  currency(code, "currency");
  // Exact input; no hidden rounding of user-supplied money, even extra zeroes.
  const a = parseParts(amount, "major", PRECISION_LIMITS.moneyScale);
  return canonicalMoney(
    a.coefficient * ten(PRECISION_LIMITS.moneyScale - a.scale),
    code,
  );
}
export function moneyFromDecimal(value, code, policy) {
  currency(code, "currency");
  const a = readDecimal(value, "decimal"),
    p = readPolicy(policy, 2, 2);
  return canonicalMoney(scaled(a, p, "conversion"), code);
}
export function moneyToDecimal(value) {
  const a = readMoney(value, "money");
  return canonicalDecimal(a.minor, PRECISION_LIMITS.moneyScale);
}
export function moneyToMajor(value) {
  const a = readMoney(value, "money");
  return formatParts(a.minor, PRECISION_LIMITS.moneyScale);
}
export function moneyFromStudio(value) {
  const v = exactObject(
    value,
    ["currency", "amountMinor"],
    "INVALID_MONEY",
    "studio",
  );
  if (typeof v.amountMinor !== "number" || !Number.isSafeInteger(v.amountMinor))
    fail("INVALID_MONEY", "studio");
  return canonicalMoney(BigInt(v.amountMinor), currency(v.currency, "studio"));
}
export function moneyToStudio(value) {
  const a = readMoney(value, "money");
  // The sole numeric conversion is exact after the safe-integer bound.
  return Object.freeze({ currency: a.currency, amountMinor: Number(a.minor) });
}
export function moneyAdd(a, b) {
  const l = readMoney(a, "left"),
    r = readMoney(b, "right");
  sameCurrency(l, r);
  return canonicalMoney(l.minor + r.minor, l.currency);
}
export function moneySubtract(a, b) {
  const l = readMoney(a, "left"),
    r = readMoney(b, "right");
  sameCurrency(l, r);
  return canonicalMoney(l.minor - r.minor, l.currency);
}
export function moneyNegate(value) {
  const a = readMoney(value, "money");
  return canonicalMoney(-a.minor, a.currency);
}
export function moneyCompare(a, b) {
  const l = readMoney(a, "left"),
    r = readMoney(b, "right");
  sameCurrency(l, r);
  return order(l.minor, r.minor);
}
export function moneyMultiply(value, scalar, policy) {
  const a = readMoney(value, "money"),
    b = readDecimal(scalar, "scalar"),
    p = readPolicy(policy, 2, 2);
  return canonicalMoney(
    roundedQuotient(a.minor * b.coefficient, ten(b.scale), p.mode, "multiply"),
    a.currency,
  );
}
export function moneyDivide(value, scalar, policy) {
  const a = readMoney(value, "money"),
    b = readDecimal(scalar, "scalar"),
    p = readPolicy(policy, 2, 2);
  return canonicalMoney(
    roundedQuotient(a.minor * ten(b.scale), b.coefficient, p.mode, "division"),
    a.currency,
  );
}
export function moneyRatio(a, b, policy) {
  const l = readMoney(a, "left"),
    r = readMoney(b, "right"),
    p = readPolicy(policy);
  sameCurrency(l, r);
  const coefficient = divideParts(
    { coefficient: l.minor, scale: 0 },
    { coefficient: r.minor, scale: 0 },
    p,
    "ratio",
  );
  return canonicalDecimal(coefficient, p.scale);
}
export function moneyRound(value, policy) {
  const a = readMoney(value, "money"),
    p = readPolicy(policy, 2);
  const factor = ten(PRECISION_LIMITS.moneyScale - p.scale);
  return canonicalMoney(
    roundedQuotient(a.minor, factor, p.mode, "round") * factor,
    a.currency,
  );
}
export function moneySum(values) {
  const items = boundedOperands(values).map((value, i) =>
    readMoney(value, "items." + i),
  );
  const first = items[0];
  let minor = 0n;
  for (const a of items) {
    sameCurrency(first, a);
    minor += a.minor;
  }
  return canonicalMoney(minor, first.currency);
}
