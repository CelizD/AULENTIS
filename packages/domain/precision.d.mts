export type Currency = "MXN" | "USD";
export type RoundingMode = "exact" | "half_even" | "half_away";
export type RoundingPolicy = Readonly<{
  version: 1;
  scale: number;
  mode: RoundingMode;
}>;
/** Canonical JSON value; validate on every boundary. Coefficient is signed integer text. */
export type Decimal = Readonly<{
  kind: "decimal";
  coefficient: string;
  scale: number;
}>;
/** Signed integer minor units represented as text; explicit supported currency. */
export type Money = Readonly<{
  kind: "money";
  currency: Currency;
  amountMinor: string;
}>;
export type StudioMoney = Readonly<{ currency: Currency; amountMinor: number }>;
export const PRECISION_VERSION: 1;
export const PRECISION_LIMITS: Readonly<{
  decimalDigits: number;
  decimalScale: number;
  formulaRoundScale: number;
  moneyScale: number;
  maxMoneyMinor: string;
  sumOperands: number;
  studioPrecision: number;
  studioScale: number;
}>;
export const SANDBOX_PRECISION_POLICY_V1: Readonly<{
  version: 1;
  decimalDivision: RoundingPolicy;
  moneyCalculation: RoundingPolicy;
  roundMode: "half_even";
}>;
export class NumericDomainError extends Error {
  readonly code: string;
  readonly path: string;
  constructor(code: string, path: string);
}
export function parseDecimal(value: string): Decimal;
export function decimalToString(value: Decimal): string;
export function decimalFromInteger(value: number): Decimal;
export function decimalToInteger(value: Decimal): number;
export function decimalFromStudio(
  value: string,
  precision: number,
  scale: number,
): Decimal;
export function decimalToStudio(
  value: Decimal,
  precision: number,
  scale: number,
): string;
export function roundingPolicy(
  scale: number,
  mode: RoundingMode,
): RoundingPolicy;
export function decimalAdd(a: Decimal, b: Decimal): Decimal;
export function decimalSubtract(a: Decimal, b: Decimal): Decimal;
export function decimalMultiply(a: Decimal, b: Decimal): Decimal;
export function decimalDivide(
  a: Decimal,
  b: Decimal,
  policy: RoundingPolicy,
): Decimal;
export function decimalRound(value: Decimal, policy: RoundingPolicy): Decimal;
export function decimalNegate(value: Decimal): Decimal;
export function decimalCompare(a: Decimal, b: Decimal): -1 | 0 | 1;
export function decimalSum(values: readonly Decimal[]): Decimal;
export function moneyFromMinor(amountMinor: string, currency: Currency): Money;
export function moneyFromMajor(amount: string, currency: Currency): Money;
export function moneyFromDecimal(
  value: Decimal,
  currency: Currency,
  policy: RoundingPolicy,
): Money;
export function moneyToDecimal(value: Money): Decimal;
export function moneyToMajor(value: Money): string;
export function moneyFromStudio(value: StudioMoney): Money;
export function moneyToStudio(value: Money): StudioMoney;
export function moneyAdd(a: Money, b: Money): Money;
export function moneySubtract(a: Money, b: Money): Money;
export function moneyNegate(value: Money): Money;
export function moneyCompare(a: Money, b: Money): -1 | 0 | 1;
export function moneyMultiply(
  value: Money,
  scalar: Decimal,
  policy: RoundingPolicy,
): Money;
export function moneyDivide(
  value: Money,
  scalar: Decimal,
  policy: RoundingPolicy,
): Money;
export function moneyRatio(a: Money, b: Money, policy: RoundingPolicy): Decimal;
export function moneyRound(value: Money, policy: RoundingPolicy): Money;
export function moneySum(values: readonly Money[]): Money;
