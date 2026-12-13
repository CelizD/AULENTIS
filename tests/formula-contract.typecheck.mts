// Compile-time contract smoke test; no execution or business computation.
import {
  compileFormula,
  parseFormula,
  validateFormulaAst,
  type FormulaField,
  type FormulaSyntax,
  type FormulaType,
  type TypedFormulaNode,
} from "@aulentis/domain/formula";

const fields: readonly FormulaField[] = [
  { key: "hours", type: "decimal", required: true },
  { key: "rate", type: "money", currency: "MXN", required: true },
];
const raw: FormulaSyntax = parseFormula("$hours * $rate");
const checked = validateFormulaAst(raw, fields);
const checked2 = compileFormula("$hours * $rate", fields);
const result: FormulaType = checked.resultType;
const node: TypedFormulaNode = checked2.ast;
if (node.kind === "binary") {
  const left: FormulaType = node.left.inferredType;
  void left;
}
if (result.kind === "money") {
  const currency: "MXN" | "USD" = result.currency;
  void currency;
}
// @ts-expect-error money bindings require explicit currency
const wrong: FormulaField = { key: "rate", type: "money", required: true };
// @ts-expect-error the syntax tree has no arbitrary function name
const invalid: FormulaSyntax = { kind: "call", name: "fetch", args: [] };
// @ts-expect-error compiled type is immutable
checked.resultType.nullable = false;
void wrong;
void invalid;
