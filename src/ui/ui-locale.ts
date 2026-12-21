import { t, type Locale } from "../shared/i18n";
import { renderHowToUse, renderWhatsNew, syncAboutDate } from "./ui-about";
import { syncWindowToggleLabel } from "./ui-actions";
import { createApplyButtonEl, createButtonEl, localeSelectEl, scanButtonEl, scanPageButtonEl, state } from "./ui-context";
import { syncNamingOptions } from "./ui-destination";
import { render } from "./ui-render";

// ── i18n ──────────────────────────────────────────────────────────────────────
export function detectLocale(): Locale {
  const lang = navigator.language.toLowerCase();
  if (lang === "pt-br" || lang.startsWith("pt")) return "pt-BR";
  if (lang.startsWith("es")) return "es";
  return "en";
}

export function applyTranslations(locale: Locale) {
  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n!, locale);
  });
  document.querySelectorAll<HTMLInputElement>("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder!, locale);
  });
  document.querySelectorAll<HTMLElement>("[data-i18n-aria-label]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel!, locale));
  });
}

export function setLocale(locale: Locale) {
  state.locale = locale;
  localeSelectEl.value = locale;
  document.documentElement.lang = locale === "pt-BR" ? "pt" : locale;
  applyTranslations(locale);
  renderWhatsNew(locale);
  renderHowToUse(locale);
  syncAboutDate(locale);
  syncWindowToggleLabel();
  syncNamingOptions();
  if (!state.busy) {
    scanButtonEl.textContent = t("btn_scan", locale);
    scanPageButtonEl.textContent = t("btn_scan_page", locale);
    createButtonEl.textContent = t("btn_create", locale);
    createApplyButtonEl.textContent = t("btn_create_apply", locale);
  }
  render();
}

// Init locale select options
