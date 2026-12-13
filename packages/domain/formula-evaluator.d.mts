import type { FormulaField, FormulaType } from "./formula.mjs";
import type { FormulaGraph, GraphScope } from "./formula-graph.mjs";
import type { StudioMoney } from "./precision.mjs";
export const EVALUATOR_VERSION: 1;
export const EVALUATION_LIMITS: Readonly<{ maxOperations: 8192 }>;
export type EvaluationOptions = Readonly<{
  policyVersion: 1;
  maxOperations: number;
}>;
export type EvaluationValue = number | string | boolean | null | StudioMoney;
export type EvaluationInputs = Readonly<Record<string, EvaluationValue>>;
export type EvaluationResult = Readonly<{
  version: 1;
  languageVersion: 1;
  precisionVersion: 1;
  policyVersion: 1;
  type: FormulaType;
  value: EvaluationValue;
  usedOperations: number;
  explanation: Readonly<{
    inputsRead: readonly string[];
    branches: readonly Readonly<{
      path: string;
      chosen: "then" | "else" | "null";
    }>[];
  }>;
}>;
export type GraphEvaluationResult = Readonly<{
  version: 1;
  scope: GraphScope;
  policyVersion: 1;
  usedOperations: number;
  results: readonly Readonly<{
    key: string;
    revision: number;
    result: EvaluationResult;
  }>[];
}>;
export class FormulaEvaluationError extends Error {
  readonly code: string;
  readonly path: string;
  readonly causeCode: string | null;
  readonly usedOperations: number;
  constructor(
    code: string,
    path: string,
    causeCode?: string | null,
    usedOperations?: number,
  );
}
export function evaluateFormula(
  source: unknown,
  fields: readonly FormulaField[],
  values: EvaluationInputs,
  options: EvaluationOptions,
): EvaluationResult;
export function evaluateFormulaAst(
  syntax: unknown,
  fields: readonly FormulaField[],
  values: EvaluationInputs,
  options: EvaluationOptions,
): EvaluationResult;
export function evaluateFormulaGraph(
  graph: FormulaGraph,
  expectedScope: GraphScope,
  values: EvaluationInputs,
  options: EvaluationOptions,
): GraphEvaluationResult;
