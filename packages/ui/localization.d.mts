export type Locale = "es-MX" | "en-US";
export type Currency = "MXN" | "USD";
export function translate(locale: Locale, es: string, en: string): string;
export function formatMoney(cents: number, locale: Locale, currency: Currency): string;
export function formatInstant(instant: string, locale: Locale, timeZone: string): string;
export function formatCount(count: number, locale: Locale, one: string, other: string): string;
export function localizeDemoMessage(message: string, locale: Locale): string;
