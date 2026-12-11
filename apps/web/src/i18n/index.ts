import { de } from "./de";
import { en, type Strings } from "./en";

export type Language = "en" | "de";

const CATALOGS: Record<Language, Strings> = { en, de };
const listeners = new Set<() => void>();
let current: Language = "en";

export let t: Strings = en;

export const i18n = {
  language: () => current,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  set(language: Language) {
    current = language;
    t = CATALOGS[language];
    if (typeof document !== "undefined") document.documentElement.lang = language;
    listeners.forEach((listener) => listener());
  },
};
