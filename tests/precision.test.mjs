import test from "node:test";
import assert from "node:assert/strict";
import * as p from "@aulentis/domain/precision";
import { compileFormula } from "@aulentis/domain/formula";
import {
  validateStudioSchema,
  validateStudioRecord,
} from "@aulentis/domain/studio";
const d = p.parseDecimal,
  text = p.decimalToString,
  policy = p.roundingPolicy;
const mx = (s) => p.moneyFromMajor(s, "MXN");
const usd = (s) => p.moneyFromMajor(s, "USD");
const major = p.moneyToMajor;
const exact = policy(2, "exact"),
  even = policy(2, "half_even"),
  away = policy(2, "half_away");
function rejects(fn, code) {
  assert.throws(
    fn,
    (e) =>
      e instanceof p.NumericDomainError &&
      e.code === code &&
      typeof e.path === "string",
  );
}

test("AT-F08.02: decimal literals, exact 0.1 + 0.2, arithmetic and signed canonical values", () => {
  assert.equal(p.PRECISION_VERSION, 1);
  assert.deepEqual(d("0.1000"), {
    kind: "decimal",
    coefficient: "1",
    scale: 1,
  });
  assert.deepEqual(d("-0.000"), {
    kind: "decimal",
    coefficient: "0",
    scale: 0,
  });
  assert.equal(text(p.decimalAdd(d("0.1"), d("0.2"))), "0.3");
  assert.equal(
    text(
      p.decimalSubtract(d("9007199254740993.125"), d("9007199254740992.125")),
    ),
    "1",
  );
  assert.equal(text(p.decimalMultiply(d("-12.345"), d("0.20"))), "-2.469");
  assert.equal(
    text(p.decimalMultiply(d("0.000001"), d("0.000001"))),
    "0.000000000001",
  );
  assert.equal(text(p.decimalNegate(d("-99.10"))), "99.1");
  assert.equal(
    p.decimalCompare(d("999999999999999999.1"), d("999999999999999999.01")),
    1,
  );
  assert.equal(p.decimalCompare(d("0"), d("-0.00")), 0);
  assert.equal(p.decimalCompare(d("-1.2"), d("-1.19")), -1);
  assert.equal(
    text(p.decimalSum([d("1.000001"), d("0.000002"), d("-1")])),
    "0.000003",
  );
  assert(Object.isFrozen(d("1.2")));
  assert.deepEqual(
    JSON.parse(JSON.stringify(d("12345678901234567890.10"))),
    d("12345678901234567890.10"),
  );
});

test("AT-F08.02: precision/scale limits and exact conversions reject overflow, floats and truncation", () => {
  for (const invalid of [
    0.1,
    null,
    true,
    NaN,
    Infinity,
    "+1",
    "01",
    ".1",
    "1.",
    "1,20",
    "1e2",
    " 1",
    "1 ",
    "1\n",
    "--1",
    "0x1",
  ])
    rejects(() => d(invalid), "INVALID_DECIMAL");
  const huge = "9".repeat(30);
  assert.equal(text(d(huge)), huge);
  rejects(() => d("1".repeat(31)), "DECIMAL_PRECISION");
  rejects(() => d("0.0000000000001"), "DECIMAL_SCALE");
  rejects(() => p.decimalAdd(d(huge), d("1")), "DECIMAL_PRECISION");
  rejects(() => p.decimalSubtract(d("-" + huge), d("1")), "DECIMAL_PRECISION");
  rejects(
    () => p.decimalMultiply(d("9".repeat(16)), d("9".repeat(15))),
    "DECIMAL_PRECISION",
  );
  rejects(
    () => p.decimalMultiply(d("0.000000000001"), d("0.1")),
    "DECIMAL_SCALE",
  );
  assert.equal(text(p.decimalMultiply(d("0.000000000001"), d("0"))), "0");
  assert.equal(
    text(p.decimalFromInteger(Number.MAX_SAFE_INTEGER)),
    String(Number.MAX_SAFE_INTEGER),
  );
  assert.equal(
    p.decimalToInteger(d("-9007199254740991")),
    Number.MIN_SAFE_INTEGER,
  );
  rejects(() => p.decimalFromInteger(9007199254740992), "INVALID_INTEGER");
  rejects(() => p.decimalFromInteger(1.5), "INVALID_INTEGER");
  rejects(() => p.decimalToInteger(d("9007199254740992")), "INTEGER_OVERFLOW");
  rejects(() => p.decimalToInteger(d("1.1")), "INEXACT_RESULT");
  // SUM avoids artificial intermediate overflow; explicit binary operations are bounded.
  assert.equal(text(p.decimalSum([d(huge), d("1"), d("-1")])), huge);
  rejects(() => p.decimalSum([d(huge), d("1")]), "DECIMAL_PRECISION");
});

test("AT-F08.02: division and versioned rounding are explicit, signed, symmetric and deterministic", () => {
  assert.equal(
    text(p.decimalDivide(d("1"), d("8"), policy(3, "exact"))),
    "0.125",
  );
  assert.equal(
    text(
      p.decimalDivide(
        d("1"),
        d("3"),
        p.SANDBOX_PRECISION_POLICY_V1.decimalDivision,
      ),
    ),
    "0.333333",
  );
  assert.equal(
    text(p.decimalDivide(d("2"), d("3"), policy(6, "half_even"))),
    "0.666667",
  );
  assert.equal(
    text(p.decimalDivide(d("-1"), d("-8"), policy(3, "exact"))),
    "0.125",
  );
  assert.equal(
    text(p.decimalDivide(d("1"), d("-8"), policy(2, "half_even"))),
    "-0.12",
  );
  assert.equal(
    text(p.decimalDivide(d("1.20"), d("0.000001"), policy(6, "exact"))),
    "1200000",
  );
  assert.equal(
    text(p.decimalDivide(d("0.000001"), d("1.2"), policy(12, "half_even"))),
    "0.000000833333",
  );
  rejects(
    () => p.decimalDivide(d("1"), d("0"), policy(6, "exact")),
    "DIVISION_BY_ZERO",
  );
  rejects(
    () => p.decimalDivide(d("1"), d("3"), policy(6, "exact")),
    "INEXACT_RESULT",
  );
  rejects(() => p.decimalDivide(d("1"), d("3")), "INVALID_POLICY");
  rejects(
    () => p.decimalDivide(d("9".repeat(30)), d("0.1"), policy(0, "exact")),
    "DECIMAL_PRECISION",
  );
  const cases = [
    ["2.5", "2", "3"],
    ["3.5", "4", "4"],
    ["-2.5", "-2", "-3"],
    ["-3.5", "-4", "-4"],
    ["0.5", "0", "1"],
    ["-0.5", "0", "-1"],
    ["2.49", "2", "2"],
    ["-2.51", "-3", "-3"],
  ];
  for (const [value, hEven, hAway] of cases) {
    assert.equal(text(p.decimalRound(d(value), policy(0, "half_even"))), hEven);
    assert.equal(text(p.decimalRound(d(value), policy(0, "half_away"))), hAway);
  }
  assert.equal(text(p.decimalRound(d("1.005"), even)), "1");
  assert.equal(text(p.decimalRound(d("1.005"), away)), "1.01");
  assert.equal(text(p.decimalRound(d("1.20"), policy(2, "exact"))), "1.2");
  rejects(() => p.decimalRound(d("1.005"), exact), "INEXACT_RESULT");
  assert(Object.isFrozen(p.SANDBOX_PRECISION_POLICY_V1));
  assert(Object.isFrozen(p.SANDBOX_PRECISION_POLICY_V1.moneyCalculation));
});

test("AT-F08.02: minor units accurately add 0.10 + 0.20 and preserve currency, sign and serialization", () => {
  const sum = p.moneyAdd(mx("0.1"), mx("0.2"));
  assert.deepEqual(sum, { kind: "money", amountMinor: "30", currency: "MXN" });
  assert.equal(major(sum), "0.30");
  assert.equal(major(p.moneySubtract(mx("1.00"), mx("1.10"))), "-0.10");
  assert.equal(major(p.moneyNegate(usd("-1.23"))), "1.23");
  assert.equal(major(mx("-0.00")), "0.00");
  assert.equal(p.moneyCompare(mx("0.01"), mx("-0.02")), 1);
  assert.equal(p.moneyCompare(mx("1.00"), mx("1")), 0);
  assert.equal(p.moneyCompare(usd("-1.01"), usd("-1.00")), -1);
  assert.equal(
    major(p.moneySum([mx("9.99"), mx("-0.99"), mx("0.10")])),
    "9.10",
  );
  assert.equal(text(p.moneyToDecimal(mx("0.30"))), "0.3");
  assert.equal(major(p.moneyFromDecimal(d("0.3"), "MXN", exact)), "0.30");
  assert.equal(major(p.moneyFromMinor("1", "USD")), "0.01");
  assert(Object.isFrozen(sum));
  assert.deepEqual(JSON.parse(JSON.stringify(sum)), sum);
  assert.deepEqual(p.moneyToStudio(sum), { amountMinor: 30, currency: "MXN" });
});

test("AT-F08.02: money scalar products, division, ratios and rounding avoid double rounding and mixed types", () => {
  assert.equal(major(p.moneyMultiply(mx("12.34"), d("2.5"), exact)), "30.85");
  assert.equal(major(p.moneyMultiply(mx("100.01"), d("2.5"), even)), "250.02");
  assert.equal(major(p.moneyMultiply(mx("100.01"), d("2.5"), away)), "250.03");
  assert.equal(major(p.moneyMultiply(mx("0.01"), d("0.5"), even)), "0.00");
  assert.equal(major(p.moneyMultiply(mx("-0.01"), d("0.5"), away)), "-0.01");
  assert.equal(major(p.moneyMultiply(mx("0.01"), d("-0.5"), away)), "-0.01");
  rejects(() => p.moneyMultiply(mx("0.01"), d("0.5"), exact), "INEXACT_RESULT");
  assert.equal(major(p.moneyDivide(mx("0.05"), d("2"), even)), "0.02");
  assert.equal(major(p.moneyDivide(mx("0.07"), d("2"), even)), "0.04");
  assert.equal(major(p.moneyDivide(mx("0.05"), d("-2"), away)), "-0.03");
  assert.equal(major(p.moneyDivide(mx("0.01"), d("0.2"), exact)), "0.05");
  rejects(() => p.moneyDivide(mx("1"), d("3"), exact), "INEXACT_RESULT");
  rejects(() => p.moneyDivide(mx("1"), d("0"), even), "DIVISION_BY_ZERO");
  assert.equal(
    text(p.moneyRatio(mx("1"), mx("8"), policy(3, "exact"))),
    "0.125",
  );
  assert.equal(
    text(p.moneyRatio(usd("2"), usd("-3"), policy(6, "half_even"))),
    "-0.666667",
  );
  rejects(
    () => p.moneyRatio(mx("1"), mx("0"), policy(6, "half_even")),
    "DIVISION_BY_ZERO",
  );
  assert.equal(major(p.moneyRound(mx("2.50"), policy(0, "half_even"))), "2.00");
  assert.equal(major(p.moneyRound(mx("3.50"), policy(0, "half_even"))), "4.00");
  assert.equal(
    major(p.moneyRound(mx("-2.50"), policy(0, "half_away"))),
    "-3.00",
  );
  assert.equal(major(p.moneyRound(mx("1.25"), policy(1, "half_even"))), "1.20");
  assert.equal(major(p.moneyRound(mx("1.35"), policy(1, "half_even"))), "1.40");
  assert.equal(major(p.moneyFromDecimal(d("-1.005"), "MXN", even)), "-1.00");
  assert.equal(major(p.moneyFromDecimal(d("-1.005"), "MXN", away)), "-1.01");
  rejects(() => p.moneyFromDecimal(d("1.005"), "MXN", exact), "INEXACT_RESULT");
  rejects(() => p.moneyMultiply(mx("1"), mx("2"), even), "INVALID_DECIMAL");
  rejects(() => p.moneyAdd(mx("1"), d("1")), "INVALID_MONEY");
});

test("AT-F08.02: all money operations reject mismatched currency and exact input overflow", () => {
  for (const op of [p.moneyAdd, p.moneySubtract, p.moneyCompare])
    rejects(() => op(mx("1"), usd("1")), "CURRENCY_MISMATCH");
  rejects(
    () => p.moneyRatio(mx("1"), usd("0"), policy(6, "half_even")),
    "CURRENCY_MISMATCH",
  );
  rejects(() => p.moneySum([mx("1"), usd("0")]), "CURRENCY_MISMATCH");
  rejects(() => p.moneyFromMajor("1", "EUR"), "INVALID_CURRENCY");
  rejects(() => p.moneyFromMajor("1", "mxn"), "INVALID_CURRENCY");
  rejects(() => p.moneyFromMajor("1", ""), "INVALID_CURRENCY");
  for (const v of ["1.001", "1.000", "0.000"])
    rejects(() => mx(v), "DECIMAL_SCALE");
  rejects(() => mx(0.1), "INVALID_DECIMAL");
  rejects(() => p.moneyFromMinor(1, "MXN"), "INVALID_MONEY");
  rejects(() => p.moneyFromMinor("-0", "MXN"), "INVALID_MONEY");
  rejects(() => p.moneyFromMinor("001", "MXN"), "INVALID_MONEY");
  const max = p.moneyFromMinor(p.PRECISION_LIMITS.maxMoneyMinor, "MXN");
  const min = p.moneyNegate(max);
  assert.equal(major(max), "90071992547409.91");
  assert.equal(p.moneyToStudio(max).amountMinor, Number.MAX_SAFE_INTEGER);
  assert.equal(p.moneyToStudio(min).amountMinor, Number.MIN_SAFE_INTEGER);
  assert.equal(major(p.moneySum([max, mx("0.01"), mx("-0.01")])), major(max));
  rejects(() => p.moneyFromMinor("9007199254740992", "MXN"), "MONEY_OVERFLOW");
  rejects(() => mx("90071992547409.92"), "MONEY_OVERFLOW");
  rejects(() => p.moneyAdd(max, mx("0.01")), "MONEY_OVERFLOW");
  rejects(() => p.moneySubtract(min, mx("0.01")), "MONEY_OVERFLOW");
  rejects(() => p.moneyMultiply(max, d("2"), even), "MONEY_OVERFLOW");
  rejects(() => p.moneyDivide(max, d("0.5"), even), "MONEY_OVERFLOW");
  rejects(() => p.moneySum([max, mx("0.01")]), "MONEY_OVERFLOW");
  rejects(() => p.moneyRound(max, policy(0, "half_even")), "MONEY_OVERFLOW");
});

test("AT-F08.02: typed formula contract is compatible with actual Studio values, explicit destination precision and currency", () => {
  const tenant = "00000000-0000-4000-8000-000000000002",
    context = { tenantId: tenant };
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
          precision: 8,
          scale: 3,
        },
        {
          key: "rate",
          label: "Tarifa",
          type: "money",
          required: true,
          currency: "MXN",
        },
        {
          key: "total",
          label: "Total",
          type: "money",
          required: true,
          currency: "MXN",
        },
        {
          key: "ratio",
          label: "Proporción",
          type: "decimal",
          required: true,
          precision: 8,
          scale: 6,
        },
        {
          key: "units",
          label: "Unidades",
          type: "integer",
          required: true,
          min: 0,
          max: 100,
        },
      ],
    },
    context,
  );
  const values = validateStudioRecord(
    schema,
    {
      hours: "2.5",
      rate: { amountMinor: 10001, currency: "MXN" },
      total: { amountMinor: 0, currency: "MXN" },
      ratio: "0.1",
      units: 3,
    },
    context,
  );
  assert.equal(values.hours, "2.500");
  const fields = schema.fields.map((f) => ({
    key: f.key,
    type: f.type,
    required: f.required,
    ...(f.type === "money" ? { currency: f.currency } : {}),
  }));
  const compiled = compileFormula("ROUND($hours * $rate, 2)", fields);
  assert.deepEqual(compiled.resultType, {
    kind: "money",
    nullable: false,
    currency: "MXN",
  });
  // Compose primitives explicitly, not an AST evaluator; the latter is F08.04.
  const hours = p.decimalFromStudio(values.hours, 8, 3);
  const rate = p.moneyFromStudio(values.rate);
  const total = p.moneyMultiply(
    rate,
    hours,
    p.SANDBOX_PRECISION_POLICY_V1.moneyCalculation,
  );
  const ratio = p.decimalDivide(d("1"), d("8"), policy(6, "exact"));
  const output = validateStudioRecord(
    schema,
    {
      ...values,
      total: p.moneyToStudio(total),
      ratio: p.decimalToStudio(ratio, 8, 6),
      units: p.decimalToInteger(p.decimalFromInteger(values.units)),
    },
    context,
  );
  assert.deepEqual(output.total, { amountMinor: 25002, currency: "MXN" });
  assert.equal(output.ratio, "0.125000");
  assert.equal(output.units, 3);
  assert.equal(p.decimalToStudio(d("0.12"), 2, 2), "0.12");
  assert.equal(p.decimalToStudio(d("0"), 2, 2), "0.00");
  assert.equal(p.decimalToStudio(d("-1.2"), 5, 3), "-1.200");
  rejects(() => p.decimalToStudio(d("1"), 2, 2), "DECIMAL_PRECISION");
  rejects(() => p.decimalToStudio(d("1.001"), 5, 2), "INEXACT_RESULT");
  rejects(() => p.decimalToStudio(d("1"), 16, 6), "INVALID_STUDIO_PRECISION");
  rejects(() => p.decimalToStudio(d("1"), 7, 7), "INVALID_STUDIO_PRECISION");
  rejects(() => p.decimalFromStudio("1.2", 5, 3), "INVALID_DECIMAL");
  rejects(() => p.decimalFromStudio("-0.00", 5, 2), "INVALID_DECIMAL");
  rejects(
    () => p.moneyFromStudio({ amountMinor: 1.5, currency: "MXN" }),
    "INVALID_MONEY",
  );
  rejects(
    () => p.moneyFromStudio({ amountMinor: 9007199254740992, currency: "MXN" }),
    "INVALID_MONEY",
  );
  rejects(
    () => p.moneyFromStudio({ amountMinor: "100", currency: "MXN" }),
    "INVALID_MONEY",
  );
  // Currency and bounds of destination schema are still validated by Studio.
  assert.throws(() =>
    validateStudioRecord(
      schema,
      { ...output, total: p.moneyToStudio(usd("1")) },
      context,
    ),
  );
});

test("AT-F08.02: forged decimal/money/policy and unsafe operands fail closed without executing getters", () => {
  for (const invalid of [
    { kind: "decimal", coefficient: 1, scale: 0 },
    { kind: "decimal", coefficient: "01", scale: 0 },
    { kind: "decimal", coefficient: "-0", scale: 0 },
    { kind: "decimal", coefficient: "20", scale: 1 },
    { kind: "decimal", coefficient: "0", scale: 2 },
    { kind: "decimal", coefficient: "1", scale: 0, tenant: "other" },
    Object.create({ kind: "decimal", coefficient: "1", scale: 0 }),
  ])
    rejects(() => text(invalid), "INVALID_DECIMAL");
  rejects(
    () => text({ kind: "decimal", coefficient: "1", scale: 13 }),
    "DECIMAL_SCALE",
  );
  rejects(
    () => text({ kind: "decimal", coefficient: "1".repeat(31), scale: 0 }),
    "DECIMAL_PRECISION",
  );
  rejects(
    () =>
      major({ kind: "money", currency: "MXN", amountMinor: "1", leak: "x" }),
    "INVALID_MONEY",
  );
  for (const invalid of [
    null,
    {},
    { version: 2, scale: 2, mode: "half_even" },
    { version: 1, scale: 2, mode: "round" },
    { version: 1, scale: -1, mode: "exact" },
    { version: 1, scale: 1.2, mode: "exact" },
    { version: 1, scale: 13, mode: "exact" },
    { version: 1, scale: 2, mode: "exact", extra: 1 },
  ])
    rejects(() => p.decimalRound(d("1"), invalid), "INVALID_POLICY");
  rejects(
    () => p.moneyFromDecimal(d("1.2"), "MXN", policy(3, "half_even")),
    "INVALID_POLICY",
  );
  rejects(
    () => p.moneyMultiply(mx("1"), d("1"), policy(1, "exact")),
    "INVALID_POLICY",
  );
  rejects(() => p.moneyDivide(mx("1"), d("2")), "INVALID_POLICY");
  rejects(
    () => p.moneyRound(mx("1"), policy(3, "half_even")),
    "INVALID_POLICY",
  );
  rejects(() => policy(1, "wrong"), "INVALID_POLICY");
  rejects(() => p.decimalSum([]), "INVALID_OPERANDS");
  rejects(() => p.moneySum(new Array(1)), "INVALID_OPERANDS");
  rejects(
    () => p.decimalSum(Array.from({ length: 17 }, () => d("1"))),
    "INVALID_OPERANDS",
  );
  let invoked = false;
  const getter = {
    kind: "decimal",
    scale: 0,
    get coefficient() {
      invoked = true;
      return "1";
    },
  };
  rejects(() => text(getter), "INVALID_DECIMAL");
  const moneyGetter = {
    kind: "money",
    currency: "MXN",
    get amountMinor() {
      invoked = true;
      return "1";
    },
  };
  rejects(() => major(moneyGetter), "INVALID_MONEY");
  const badPolicy = {
    version: 1,
    scale: 2,
    get mode() {
      invoked = true;
      return "exact";
    },
  };
  rejects(() => p.decimalRound(d("1"), badPolicy), "INVALID_POLICY");
  const arr = [d("1")];
  Object.setPrototypeOf(arr, {
    map() {
      invoked = true;
    },
  });
  rejects(() => p.decimalSum(arr), "INVALID_OPERANDS");
  assert.equal(invoked, false);
  assert.throws(
    () => p.moneyFromMinor("private-amount", "MXN"),
    (e) =>
      e instanceof p.NumericDomainError &&
      !e.message.includes("private-amount"),
  );
});

test("AT-F08.02: synthetic property checks against integer arithmetic, signed ties, and JSON round-trip", () => {
  for (let n = -50; n <= 50; n++) {
    for (let k = -4; k <= 4; k++) {
      const a = p.moneyFromMinor(String(n), "MXN"),
        b = p.moneyFromMinor(String(k), "MXN");
      assert.equal(p.moneyAdd(a, b).amountMinor, String(n + k));
      assert.equal(p.moneySubtract(a, b).amountMinor, String(n - k));
      assert.equal(
        p.moneyMultiply(a, p.decimalFromInteger(k), exact).amountMinor,
        String(n * k),
      );
      const da = p.decimalFromInteger(n),
        db = p.decimalFromInteger(k);
      assert.equal(text(p.decimalAdd(da, db)), String(n + k));
      assert.equal(text(p.decimalMultiply(da, db)), String(n * k));
      assert.deepEqual(p.moneyFromStudio(p.moneyToStudio(a)), a);
    }
    // Half-cent ties in both directions, expected even integer is independent
    // of the implementation's quotient/remainder algorithm.
    const sign = n < 0 ? -1 : 1,
      abs = Math.abs(n);
    const lower = Math.floor(abs / 2);
    const expected =
      abs % 2 === 0 ? lower : lower % 2 === 0 ? lower : lower + 1;
    assert.equal(
      p.moneyDivide(p.moneyFromMinor(String(n), "MXN"), d("2"), even)
        .amountMinor,
      String(sign * expected),
    );
  }
});
