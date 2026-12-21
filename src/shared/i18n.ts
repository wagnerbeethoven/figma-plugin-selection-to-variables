import { en } from "./locales/en";
import { es } from "./locales/es";
import { ptBR } from "./locales/pt-BR";

export type Locale = "en" | "pt-BR" | "es";

export const SUPPORTED_LOCALES: Locale[] = ["en", "pt-BR", "es"];

export const LOCALE_LABELS: Record<Locale, string> = {
  "en": "English",
  "pt-BR": "Português",
  "es": "Español",
};

const messages: Record<Locale, Record<string, string>> = {
  en,
  "pt-BR": ptBR,
  es,
};

export function t(
  key: string,
  locale: Locale,
  vars?: Record<string, string | number>
): string {
  let str = messages[locale]?.[key] ?? messages["en"][key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.split(`{${k}}`).join(String(v));
    }
  }
  return str;
}
