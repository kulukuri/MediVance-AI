import i18n, { Language } from "../locales/i18n";

export type { Language };

export function t(lang: Language, key: string): string {
  return i18n.t(key, { lng: lang });
}
