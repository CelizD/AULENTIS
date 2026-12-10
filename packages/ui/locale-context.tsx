"use client";
import { createContext, useContext, type ReactNode } from "react";
import { translate, type Locale } from "./localization.mjs";
const LocaleContext = createContext<Locale>("es-MX");
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}
export function useLocale() {
  const locale = useContext(LocaleContext);
  return { locale, t: (es: string, en: string) => translate(locale, es, en) };
}
