// Test-only parity harness. No runtime endpoint, external input, or executable workbook importer.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import {
  corpus,
  policyOnly,
  discrepancyReasons,
} from "../tests/fixtures/formula-parity-corpus.mjs";
import { compileFormula } from "@aulentis/domain/formula";
import { compileFormulaGraph } from "@aulentis/domain/formula-graph";
import {
  evaluateFormula,
  evaluateFormulaGraph,
  FormulaEvaluationError,
} from "@aulentis/domain/formula-evaluator";

export const referencePath = new URL(
  "../tests/fixtures/formula-parity-reference.json",
  import.meta.url,
);
export const corpusHash = () =>
  createHash("sha256")
    .update(JSON.stringify({ corpus, policyOnly, discrepancyReasons }))
    .digest("hex");
export const scope = Object.freeze({
  institutionId: "00000000-0000-4000-8000-000000000001",
  entityId: "00000000-0000-4000-8000-000000000002",
  schemaRevision: 1,
  graphRevision: 1,
});
const options = Object.freeze({ policyVersion: 1, maxOperations: 8192 });
const outcome = (r) => ({ kind: r.type.kind, value: r.value });
const err = (e) => ({ kind: "error", code: e.code, causeCode: e.causeCode });
function evalOne(fixture, source) {
  try {
    return outcome(
      evaluateFormula(source, fixture.fields, fixture.inputs, {
        ...options,
        maxOperations: fixture.maxOperations ?? options.maxOperations,
      }),
    );
  } catch (e) {
    if (e instanceof FormulaEvaluationError) return err(e);
    throw e;
  }
}
export function graphFor(fixture, expectedScope = scope) {
  const computed = new Set(fixture.outputs.map((o) => o.key));
  const defs = fixture.outputs.map((o) => ({
    key: o.key,
    source: o.source,
    revision: 1,
    schemaRevision: expectedScope.schemaRevision,
    languageVersion: 1,
    precisionVersion: 1,
    dependencyVersions: compileFormula(o.source, fixture.fields)
      .references.filter((k) => computed.has(k))
      .map((key) => ({ key, revision: 1 })),
  }));
  return compileFormulaGraph(expectedScope, fixture.fields, defs);
}
export function evaluateFixture(fixture) {
  if (!fixture.graph)
    return {
      [fixture.outputs[0].key]: evalOne(fixture, fixture.outputs[0].source),
    };
  const graph = graphFor(fixture);
  const result = evaluateFormulaGraph(graph, scope, fixture.inputs, options);
  return Object.fromEntries(
    result.results.map((r) => [r.key, outcome(r.result)]),
  );
}
export const readReference = () =>
  JSON.parse(readFileSync(referencePath, "utf8"));
const referenceKey = (fixture, output) => fixture.id + "/" + output.key;
export function expectedReferenceKeys() {
  return corpus.flatMap((f) => f.outputs.map((o) => referenceKey(f, o))).sort();
}
function verifyReference(reference) {
  if (
    reference.version !== 1 ||
    reference.corpusSha256 !== corpusHash() ||
    reference.provenance?.engine !== "LibreOffice Calc" ||
    typeof reference.provenance.version !== "string" ||
    reference.provenance.version.length === 0 ||
    reference.provenance.mode !== "generated-synthetic-xlsx-recalculated" ||
    reference.provenance.microsoftExcelExecuted !== false ||
    !reference.results ||
    !isDeepStrictEqual(
      Object.keys(reference.results).sort(),
      expectedReferenceKeys(),
    )
  )
    throw new Error("STALE_OR_INCOMPLETE_REFERENCE");
}
// Exact outcome shapes: no tolerances, no currency conversion, no generic waiver.
function compare(fixture, output, actual, reference) {
  const common = {
    fixture: fixture.id,
    group: fixture.group,
    key: output.key,
    expected: output.expected,
    actual,
    reference,
  };
  if (!isDeepStrictEqual(actual, output.expected))
    return { ...common, status: "unexpected", reason: "DOMAIN_REGRESSION" };
  if (output.knownDifference) {
    const k = output.knownDifference;
    if (
      !Object.hasOwn(discrepancyReasons, k.reason) ||
      !isDeepStrictEqual(reference, k.reference) ||
      isDeepStrictEqual(actual, reference)
    )
      return { ...common, status: "unexpected", reason: "DIFFERENCE_CHANGED" };
    return { ...common, status: "explained", reason: k.reason };
  }
  if (output.referenceKind === "error") {
    if (
      !isDeepStrictEqual(reference, {
        kind: "spreadsheet_error",
        code: output.referenceError,
      })
    )
      return {
        ...common,
        status: "unexpected",
        reason: "REFERENCE_ERROR_CHANGED",
      };
    return { ...common, status: "matched", reason: "ERROR_EQUIVALENT" }; // exact DSL code and exact spreadsheet error asserted.
  }
  return {
    ...common,
    status: isDeepStrictEqual(actual, reference) ? "matched" : "unexpected",
    reason: isDeepStrictEqual(actual, reference) ? null : "REFERENCE_MISMATCH",
  };
}
export function buildParityReport(
  reference = readReference(),
  evaluate = evaluateFixture,
) {
  verifyReference(reference);
  const comparisons = corpus.flatMap((f) => {
    const actual = evaluate(f);
    // Check exact output set, even for graph evaluations.
    if (
      !isDeepStrictEqual(
        Object.keys(actual).sort(),
        f.outputs.map((o) => o.key).sort(),
      )
    )
      throw new Error("OUTPUT_SET_MISMATCH: " + f.id);
    return f.outputs.map((o) =>
      compare(f, o, actual[o.key], reference.results[referenceKey(f, o)]),
    );
  });
  const safeguards = policyOnly.map((f) => {
    const actual = evalOne(f, f.source);
    return {
      fixture: f.id,
      expected: f.expected,
      actual,
      status: isDeepStrictEqual(actual, f.expected) ? "passed" : "failed",
    };
  });
  const summary = {
    cases: corpus.length,
    comparisons: comparisons.length,
    matched: comparisons.filter((r) => r.status === "matched").length,
    explained: comparisons.filter((r) => r.status === "explained").length,
    unexpected: comparisons.filter((r) => r.status === "unexpected").length,
    safeguards: safeguards.length,
    safeguardsPassed: safeguards.filter((r) => r.status === "passed").length,
  };
  const sandboxPassed =
    summary.unexpected === 0 && summary.safeguardsPassed === summary.safeguards;
  return {
    version: 1,
    corpusSha256: corpusHash(),
    reference: reference.provenance,
    summary,
    sandboxPassed,
    comparisons,
    safeguards,
    institutionalAcceptance: {
      status: "blocked",
      reasons: [
        "NO_APPROVED_ANONYMIZED_INSTITUTIONAL_FIXTURES",
        "NO_APPROVED_ROUNDING_NULL_AND_CURRENCY_RULES",
        "NO_INSTITUTIONAL_SIGNOFF",
      ],
      microsoftExcelVerified: false,
      phaseClosed: false,
    },
  };
}
export function parityExitCode(report, closureGate = false) {
  if (!report.sandboxPassed) return 1;
  // Technical pass is not institutional acceptance; this synthetic runner can never approve closure.
  return closureGate ? 2 : 0;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const args = process.argv.slice(2);
    if (args.some((a) => a !== "--closure-gate") || args.length > 1)
      throw new Error("INVALID_PARITY_ARGUMENT");
    const report = buildParityReport();
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    process.exitCode = parityExitCode(report, args.includes("--closure-gate"));
  } catch (e) {
    // Only the source-controlled synthetic corpus is eligible for this test report.
    console.error("Formula parity harness failed:", e.message);
    process.exitCode = 1;
  }
}
