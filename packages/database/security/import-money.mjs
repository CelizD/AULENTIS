import { studioFields } from "../../domain/studio-records.mjs";
import { SecurityError } from "./store.mjs";

// Per schema field and currency; never sum different currencies or use floating point.
export function moneyTotals(snapshot, rows) {
  return studioFields(snapshot)
    .filter((field) => field.type === "money")
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({ key, currency }) => {
      let sum = 0n;
      let count = 0;
      for (const values of rows) {
        if (!values || !Object.hasOwn(values, key) || values[key] === null)
          continue;
        const value = values[key];
        if (
          !value ||
          value.currency !== currency ||
          !Number.isSafeInteger(value.amountMinor)
        )
          throw new SecurityError(409, "INVALID_RECONCILIATION_MONEY");
        sum += BigInt(value.amountMinor);
        count++;
      }
      return { field: key, currency, count, amountMinor: sum.toString() };
    });
}

export function moneyAdjustment(committed, before) {
  if (committed.length !== before.length)
    throw new SecurityError(409, "INVALID_RECONCILIATION_MONEY");
  return committed.map((total, index) => {
    const previous = before[index];
    if (total.field !== previous.field || total.currency !== previous.currency)
      throw new SecurityError(409, "INVALID_RECONCILIATION_MONEY");
    return {
      field: total.field,
      currency: total.currency,
      amountMinor: (
        BigInt(total.amountMinor) - BigInt(previous.amountMinor)
      ).toString(),
    };
  });
}
