import {
  parseDecimal,
  moneyFromMajor,
  moneyMultiply,
  moneyToStudio,
  decimalDivide,
  roundingPolicy,
  SANDBOX_PRECISION_POLICY_V1,
  type Decimal,
  type Money,
  type StudioMoney,
  type RoundingPolicy,
} from "@aulentis/domain/precision";
const amount: Money = moneyFromMajor("0.30", "MXN");
const scalar: Decimal = parseDecimal("2.50");
const policy: RoundingPolicy = roundingPolicy(2, "exact");
const result: Money = moneyMultiply(amount, scalar, policy);
const output: StudioMoney = moneyToStudio(result);
const ratio: Decimal = decimalDivide(
  scalar,
  scalar,
  SANDBOX_PRECISION_POLICY_V1.decimalDivision,
);
void output;
void ratio;
// @ts-expect-error no ambient/default rounding policy for division
decimalDivide(scalar, scalar);
// @ts-expect-error no scalar money coercion
moneyMultiply(amount, amount, policy);
// @ts-expect-error not a supported currency
moneyFromMajor("1", "EUR");
// @ts-expect-error no numeric-decimal coercion
parseDecimal(0.1);
// @ts-expect-error immutable minor units
result.amountMinor = "100";
// @ts-expect-error version is part of the precision contract
const bad: RoundingPolicy = { version: 2, scale: 2, mode: "exact" };
void bad;
