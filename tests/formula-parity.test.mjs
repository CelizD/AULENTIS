import test from "node:test";
import assert from "node:assert/strict";
import {
  buildParityReport,
  evaluateFixture,
  readReference,
  expectedReferenceKeys,
  graphFor,
  parityExitCode,
} from "../scripts/formula-parity.mjs";
import { corpus } from "./fixtures/formula-parity-corpus.mjs";
import { evaluateFormulaGraph } from "@aulentis/domain/formula-evaluator";
import { calculateRecord } from "../packages/database/security/formula-calculations.mjs";

test("AT-F08.06 / AT-X05 golden workbook corpus has exact matches, explained differences, and zero unknown discrepancies", () => {
  const report = buildParityReport();
  assert.deepEqual(report.summary, {
    cases: 27,
    comparisons: 43,
    matched: 34,
    explained: 9,
    unexpected: 0,
    safeguards: 5,
    safeguardsPassed: 5,
  });
  assert.equal(report.sandboxPassed, true);
  assert.equal(parityExitCode(report), 0);
  assert.equal(report.institutionalAcceptance.status, "blocked");
  assert.equal(report.institutionalAcceptance.phaseClosed, false);
  assert.equal(report.institutionalAcceptance.microsoftExcelVerified, false);
  assert.equal(parityExitCode(report, true), 2);
  assert.deepEqual(report, buildParityReport()); // determinism, no clock or random.
});
test("F08.06 teacher-payment cases compare every graph output and have exact money, no real payroll approval", () => {
  const r = buildParityReport(),
    pay = r.comparisons.filter((x) => x.group === "teacher_pay");
  assert.equal(pay.length, 20);
  assert.ok(pay.every((x) => x.status === "matched"));
  const allowed = pay.find(
    (x) => x.fixture === "teacher_approved" && x.key === "net",
  );
  assert.deepEqual(allowed.actual, {
    kind: "money",
    value: { currency: "MXN", amountMinor: 230460 },
  });
  const blocked = pay.find(
    (x) => x.fixture === "teacher_not_approved" && x.key === "net",
  );
  assert.deepEqual(blocked.actual, {
    kind: "money",
    value: { currency: "MXN", amountMinor: 0 },
  });
});
test("F08.06 each explained discrepancy pins both operands and reason; altered reference or policy behavior fails closed", () => {
  const changed = readReference();
  changed.results["round_tie_even_positive/result"] = {
    kind: "decimal",
    value: "1.26",
  };
  const report = buildParityReport(changed);
  assert.equal(report.sandboxPassed, false);
  assert.equal(parityExitCode(report), 1);
  assert.equal(
    report.comparisons.find((x) => x.fixture === "round_tie_even_positive")
      .reason,
    "DIFFERENCE_CHANGED",
  );
  const drift = buildParityReport(readReference(), (f) => {
    const v = evaluateFixture(f);
    if (f.id === "round_tie_even_positive")
      v.result = { kind: "decimal", value: "1.25" };
    return v;
  });
  assert.equal(drift.sandboxPassed, false);
  assert.equal(
    drift.comparisons.find((x) => x.fixture === "round_tie_even_positive")
      .reason,
    "DOMAIN_REGRESSION",
  );
  assert.equal(parityExitCode(drift, true), 1);
});
test("F08.06 a one-cent change or wrong currency must never pass as tolerance", () => {
  for (const value of [
    { amountMinor: 10451, currency: "MXN" },
    { amountMinor: 10450, currency: "USD" },
  ]) {
    const ref = readReference();
    ref.results["mxn_total/result"] = { kind: "money", value };
    const report = buildParityReport(ref);
    assert.equal(report.summary.unexpected, 1);
    assert.equal(report.sandboxPassed, false);
    assert.equal(
      report.comparisons.find((x) => x.fixture === "mxn_total").reason,
      "REFERENCE_MISMATCH",
    );
  }
  const ref = readReference();
  ref.results["division_zero/result"] = {
    kind: "spreadsheet_error",
    code: "#VALUE!",
  };
  assert.equal(
    buildParityReport(ref).comparisons.find(
      (x) => x.fixture === "division_zero",
    ).reason,
    "REFERENCE_ERROR_CHANGED",
  );
});
test("F08.06 rejects stale corpus hash, missing and extra reference observations", () => {
  const r = readReference();
  assert.deepEqual(Object.keys(r.results).sort(), expectedReferenceKeys());
  for (const alter of [
    (x) => {
      x.corpusSha256 = "0".repeat(64);
    },
    (x) => {
      delete x.results["teacher_approved/net"];
    },
    (x) => {
      x.results["invented/result"] = { kind: "integer", value: 1 };
    },
    (x) => {
      x.provenance.microsoftExcelExecuted = true;
    },
  ]) {
    const bad = readReference();
    alter(bad);
    assert.throws(
      () => buildParityReport(bad),
      /STALE_OR_INCOMPLETE_REFERENCE/,
    );
  }
  assert.throws(
    () =>
      buildParityReport(readReference(), (f) =>
        f.id === "teacher_approved" ? {} : evaluateFixture(f),
      ),
    /OUTPUT_SET_MISMATCH/,
  );
});
test("F08.06 full calculation and selective server evaluation reproduce golden teacher-pay results", () => {
  const a = corpus.find((c) => c.id === "teacher_approved"),
    b = corpus.find((c) => c.id === "teacher_not_approved"),
    g = graphFor(a);
  const snapshot = {
    sections: [
      {
        fields: a.fields.map((f) => ({
          field: {
            ...f,
            label: f.key,
            ...(f.type === "decimal" ? { precision: 15, scale: 6 } : {}),
          },
        })),
      },
    ],
  };
  const first = calculateRecord(g, snapshot, a.inputs);
  const expected = Object.fromEntries(
    b.outputs.map((x) => [x.key, x.expected]),
  );
  const selective = calculateRecord(g, snapshot, b.inputs, {
    graph: g,
    raw: a.inputs,
    result: first,
    provenance: { jobId: "synthetic", graphRevision: 1, recordRevision: 1 },
  });
  const full = calculateRecord(g, snapshot, b.inputs);
  assert.deepEqual(selective.results, full.results);
  assert.deepEqual(selective.recalculated, ["net", "net_ratio"]);
  assert.ok(selective.usedOperations < full.usedOperations);
  assert.deepEqual(
    Object.fromEntries(
      selective.results.map((x) => [
        x.key,
        { kind: x.result.type.kind, value: x.result.value },
      ]),
    ),
    expected,
  );
  assert.deepEqual(
    evaluateFormulaGraph(g, g.scope, a.inputs, {
      policyVersion: 1,
      maxOperations: 8192,
    }).results.map((x) => x.result.value),
    first.results.map((x) => x.result.value),
  );
});
