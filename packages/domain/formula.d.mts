export type FormulaFieldType =
  | "integer"
  | "decimal"
  | "money"
  | "text"
  | "boolean"
  | "date"
  | "enum"
  | "relation"
  | "attachment";
export type FormulaKind =
  | Exclude<FormulaFieldType, "relation" | "attachment">
  | "null";
export type FormulaCurrency = "MXN" | "USD";
export type FormulaField =
  | Readonly<{
      key: string;
      required: boolean;
      type: Exclude<FormulaFieldType, "money">;
    }>
  | Readonly<{
      key: string;
      required: boolean;
      type: "money";
      currency: FormulaCurrency;
    }>;
export type FormulaType = Readonly<
  | { kind: Exclude<FormulaKind, "money">; nullable: boolean }
  | { kind: "money"; nullable: boolean; currency: FormulaCurrency }
>;
export type UnaryOperator = "+" | "-";
export type BinaryOperator =
  | "+"
  | "-"
  | "*"
  | "/"
  | "=="
  | "!="
  | "<"
  | "<="
  | ">"
  | ">=";
export type FormulaFunction = "IF" | "SUM" | "ROUND";
type Literal = Readonly<
  | {
      kind: "literal";
      literalType: "integer" | "decimal" | "text";
      value: string;
    }
  | { kind: "literal"; literalType: "boolean"; value: boolean }
  | { kind: "literal"; literalType: "null"; value: null }
>;
type Reference = Readonly<{ kind: "reference"; key: string }>;
export type FormulaSyntax =
  | Literal
  | Reference
  | Readonly<{ kind: "unary"; op: UnaryOperator; operand: FormulaSyntax }>
  | Readonly<{
      kind: "binary";
      op: BinaryOperator;
      left: FormulaSyntax;
      right: FormulaSyntax;
    }>
  | Readonly<{
      kind: "call";
      name: FormulaFunction;
      args: readonly FormulaSyntax[];
    }>;
export type TypedFormulaNode = (
  | Literal
  | Reference
  | Readonly<{ kind: "unary"; op: UnaryOperator; operand: TypedFormulaNode }>
  | Readonly<{
      kind: "binary";
      op: BinaryOperator;
      left: TypedFormulaNode;
      right: TypedFormulaNode;
    }>
  | Readonly<{
      kind: "call";
      name: FormulaFunction;
      args: readonly TypedFormulaNode[];
    }>
) &
  Readonly<{ inferredType: FormulaType }>;
export type CompiledFormula = Readonly<{
  version: 1;
  syntax: FormulaSyntax;
  ast: TypedFormulaNode;
  resultType: FormulaType;
  references: readonly string[];
}>;
export const FORMULA_VERSION: 1;
export const FORMULA_LIMITS: Readonly<{
  source: number;
  tokens: number;
  nodes: number;
  depth: number;
  args: number;
  fields: number;
  text: number;
  precision: number;
  scale: number;
}>;
export class FormulaValidationError extends Error {
  readonly code: string;
  readonly path: string;
  readonly offset: number | null;
  constructor(code: string, path: string, offset?: number | null);
}
export function parseFormula(source: unknown): FormulaSyntax;
export function validateFormulaAst(
  input: unknown,
  fields: readonly FormulaField[],
): CompiledFormula;
export function compileFormula(
  source: unknown,
  fields: readonly FormulaField[],
): CompiledFormula;
