import type { CompiledFormula, FormulaField } from "./formula.mjs";
export const GRAPH_VERSION: 1;
export const GRAPH_LIMITS: Readonly<{
  fields: number;
  formulas: number;
  edges: number;
  sourceBytes: number;
  revision: number;
}>;
export type GraphScope = Readonly<{
  institutionId: string;
  entityId: string;
  schemaRevision: number;
  graphRevision: number;
}>;
export type DependencyPin = Readonly<{ key: string; revision: number }>;
export type FormulaDefinition = Readonly<{
  key: string;
  revision: number;
  schemaRevision: number;
  languageVersion: 1;
  precisionVersion: 1;
  source: string;
  dependencyVersions: readonly DependencyPin[];
}>;
export type GraphFormula = FormulaDefinition &
  Readonly<{ compiled: CompiledFormula }>;
export type GraphEdge = Readonly<
  | { from: string; to: string; kind: "input" }
  | { from: string; to: string; kind: "formula"; revision: number }
>;
export type FormulaGraph = Readonly<{
  version: 1;
  scope: GraphScope;
  fields: readonly FormulaField[];
  formulas: readonly GraphFormula[];
  edges: readonly GraphEdge[];
  order: readonly string[];
}>;
export type GraphChanges = Readonly<{
  inputs: readonly string[];
  formulas: readonly string[];
}>;
export type RecalculationPlan = Readonly<{
  scope: GraphScope;
  changedInputs: readonly string[];
  changedFormulas: readonly string[];
  order: readonly string[];
  work: readonly DependencyPin[];
  removed: readonly string[];
  full: boolean;
}>;
export class FormulaGraphError extends Error {
  readonly code: string;
  readonly path: string;
  readonly causeCode: string | null;
  readonly cycle: readonly string[];
  constructor(
    code: string,
    path: string,
    causeCode?: string | null,
    cycle?: readonly string[],
  );
}
export function compileFormulaGraph(
  scope: GraphScope,
  fields: readonly FormulaField[],
  definitions: readonly FormulaDefinition[],
): FormulaGraph;
export function planRecalculation(
  graph: FormulaGraph,
  expectedScope: GraphScope,
  changes: GraphChanges,
): RecalculationPlan;
export function planGraphTransition(
  previous: FormulaGraph,
  next: FormulaGraph,
): RecalculationPlan;
