import {
  evaluateFormula,
  evaluateFormulaAst,
  evaluateFormulaGraph,
  type EvaluationOptions,
  type EvaluationResult,
} from "@aulentis/domain/formula-evaluator";
import { compileFormula, type FormulaField } from "@aulentis/domain/formula";
import {
  compileFormulaGraph,
  type GraphScope,
} from "@aulentis/domain/formula-graph";
const opts: EvaluationOptions = { policyVersion: 1, maxOperations: 128 };
const fields: readonly FormulaField[] = [
  { key: "x", type: "decimal", required: true },
];
const result: EvaluationResult = evaluateFormula(
  "$x + 1",
  fields,
  { x: "2.10" },
  opts,
);
evaluateFormulaAst(
  compileFormula("$x", fields).syntax,
  fields,
  { x: "1" },
  opts,
);
declare const scope: GraphScope;
const graph = compileFormulaGraph(scope, fields, []);
const run = evaluateFormulaGraph(graph, scope, {}, opts);
// @ts-expect-error immutable output
result.value = "9";
// @ts-expect-error immutable explanation
result.explanation.inputsRead.push("x");
// @ts-expect-error no unversioned policies
evaluateFormula("1", [], {}, { maxOperations: 1 });
// @ts-expect-error no arbitrary structured values
evaluateFormula("$x", fields, { x: { amount: 1 } }, opts);
// @ts-expect-error immutable graph results
run.results.push(run.results[0]);
