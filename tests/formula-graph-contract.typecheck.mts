import {
  compileFormulaGraph,
  planRecalculation,
  planGraphTransition,
  type GraphScope,
  type FormulaDefinition,
  type FormulaGraph,
  type RecalculationPlan,
} from "@aulentis/domain/formula-graph";
import type { FormulaField } from "@aulentis/domain/formula";
const scope: GraphScope = {
  institutionId: "00000000-0000-4000-8000-000000000001",
  entityId: "00000000-0000-4000-8000-000000000002",
  schemaRevision: 1,
  graphRevision: 1,
};
const fields: readonly FormulaField[] = [
  { key: "hours", type: "decimal", required: true },
];
const definitions: readonly FormulaDefinition[] = [
  {
    key: "hours",
    revision: 1,
    schemaRevision: 1,
    languageVersion: 1,
    precisionVersion: 1,
    source: "1.0",
    dependencyVersions: [],
  },
];
const g: FormulaGraph = compileFormulaGraph(scope, fields, definitions);
const p: RecalculationPlan = planRecalculation(g, scope, {
  inputs: [],
  formulas: ["hours"],
});
const transition = planGraphTransition(g, g);
const ast = g.formulas[0].compiled.ast;
void ast;
void transition;
// @ts-expect-error graph scope is required
planRecalculation(g, { inputs: [], formulas: [] });
// @ts-expect-error scope pins cannot be mutated
scope.graphRevision = 3;
// @ts-expect-error graph plans are immutable
p.work.push({ key: "hours", revision: 2 });
// @ts-expect-error contracts are versioned explicitly
const bad: FormulaDefinition = { ...definitions[0], precisionVersion: 2 };
void bad;
