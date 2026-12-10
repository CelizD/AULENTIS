/** @typedef {"es-MX"|"en-US"} Locale */
/** @typedef {"MXN"|"USD"} Currency */
/** @param {Locale} locale @param {string} es @param {string} en */
export const translate = (locale, es, en) => locale === "en-US" ? en : es;
/** @param {number} cents @param {Locale} locale @param {Currency} currency */
export function formatMoney(cents, locale, currency) {
  if (!Number.isSafeInteger(cents)) throw new TypeError("Invalid minor units");
  return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "code" }).format(cents / 100);
}
/** @param {string} instant @param {Locale} locale @param {string} timeZone */
export function formatInstant(instant, locale, timeZone) {
  const date = new Date(instant);
  if (!Number.isFinite(date.valueOf())) throw new TypeError("Invalid instant");
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(date) + " (" + timeZone + ")";
}
/** @param {number} count @param {Locale} locale @param {string} one @param {string} other */
export function formatCount(count, locale, one, other) {
  return new Intl.NumberFormat(locale).format(count) + " " + (new Intl.PluralRules(locale).select(count) === "one" ? one : other);
}
