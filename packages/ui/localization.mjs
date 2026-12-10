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

// Presentation-only translations for the existing demo domain errors. Never translate identifiers or stored values.
const demoMessages = new Map(Object.entries({
  "Aplicación creada.": "Application created.",
  "Estado actualizado.": "Status updated.",
  "Borrador creado.": "Draft created.",
  "Define entre 1 y 40 campos.": "Define between 1 and 40 fields.",
  "Campo inválido o duplicado.": "Invalid or duplicate field.",
  "Importe inválido: máximo dos decimales": "Invalid amount: at most two decimal places",
  "Horas enteras inválidas": "Invalid whole hours",
  "Importe fuera de rango": "Amount out of range",
  "La solicitud no está pendiente": "The request is not pending",
  "Transición inválida": "Invalid transition",
  "Archivo demasiado grande": "File too large",
  "Demasiadas columnas": "Too many columns",
  "Demasiadas filas": "Too many rows",
  "CSV inválido después de comillas": "Invalid CSV after closing quote",
  "Comillas inválidas": "Invalid quotes",
  "Comillas sin cerrar": "Unclosed quotes",
  "Archivo vacío": "Empty file",
  "Máximo 2000 registros": "At most 2,000 records",
  "Encabezados vacíos o duplicados": "Empty or duplicate headers",
  "Faltan columnas requeridas": "Required columns are missing",
  "Número de columnas distinto al encabezado": "Column count differs from header",
  "Formato local inválido": "Invalid local format",
  "No se pudo recuperar la sesión local. Los datos guardados no se sobrescribirán. Restablece la demo si deseas descartarlos.": "Could not restore the local session. Saved data will not be overwritten. Reset the demo to discard it.",
  "No se pudo guardar: almacenamiento local lleno o desactivado.": "Could not save: local storage is full or disabled.",
  "No se pudo guardar: almacenamiento local lleno o desactivado. Reintenta sin perder los datos.": "Could not save: local storage is full or disabled. Retry without losing your input.",
  "Límite de registros alcanzado": "Record limit reached",
  "Registro inexistente": "Record not found",
  "Nombre y departamento requeridos": "Name and department are required",
  "Máximo 40 aplicaciones de demostración": "At most 40 demo applications",
  "Máximo 10 aprobaciones": "At most 10 approvals",
  "Máximo 3 MB": "Maximum 3 MB",
  "Hoja inválida o demasiado grande": "Invalid or oversized sheet",
  "No se admiten fórmulas ni celdas complejas": "Formulas and complex cells are not supported",
  "Solo CSV o XLSX": "CSV or XLSX only",
  "Corrige el archivo antes de importar": "Correct the file before importing",
  "No se pudieron recuperar los datos locales.": "Local data could not be restored."
}));
const fieldSuffixes = Object.entries({
  ": requerido": ": required",
  ": máximo 2000 caracteres": ": at most 2,000 characters",
  ": número inválido": ": invalid number",
  ": fuera de rango": ": out of range",
  ": use sí o no": ": use yes or no",
  ": use AAAA-MM-DD": ": use YYYY-MM-DD",
  ": fecha inválida": ": invalid date"
});
/** @param {string} message @param {Locale} locale */
export function localizeDemoMessage(message, locale) {
  if (!message) return message;
  const imported = /^(\d+) borradores importados\.$/.exec(message);
  if (imported) return formatCount(Number(imported[1]), locale, translate(locale,"borrador importado","draft imported"), translate(locale,"borradores importados","drafts imported")) + ".";
  if (locale !== "en-US") return message;
  const exact = demoMessages.get(message);
  if (exact !== undefined) return exact;
  for (const [suffix, translated] of fieldSuffixes) {
    if (message.endsWith(suffix)) return message.slice(0, -suffix.length) + translated;
  }
  return "The operation could not be completed. Review your input and try again.";
}
