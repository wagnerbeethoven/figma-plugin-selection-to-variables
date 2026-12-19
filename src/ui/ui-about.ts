import { aboutBuildDateEl, aboutButtonEl, aboutCloseButtonEl, aboutDialogEl, aboutVersionEl, state, whatsNewListEl, whatsNewSummaryEl } from "./ui-context";
import { escapeHtml, formatBuildDate } from "./ui-format";
import { Locale, t } from "../shared/i18n";

declare const PLUGIN_VERSION: string;
declare const PLUGIN_BUILD_DATE: string;

export function syncAboutDate(locale: Locale) {
  aboutBuildDateEl.textContent = formatBuildDate(PLUGIN_BUILD_DATE, locale);
}


export function renderWhatsNew(locale: Locale) {
  whatsNewSummaryEl.textContent = t("whats_new_title", locale, { version: PLUGIN_VERSION });
  const items = [
    "release_cleanup",
    "release_report",
    "release_undo_mode",
    "release_structure",
    "release_roles",
    "release_contrast",
    "release_naming",
    "release_review",
    "release_preview",
    "release_guide",
    "release_results",
    "release_defaults",
    "release_theme",
    "release_keyboard",
  ];
  whatsNewListEl.innerHTML = items
    .map((key) => `<li>${escapeHtml(t(key, locale))}</li>`)
    .join("");
}

export function renderHowToUse(locale: Locale) {
  const howToEl = document.getElementById("howToUseList");
  if (!howToEl) return;
  const steps = [
    "how_step_1",
    "how_step_2",
    "how_step_3",
    "how_step_4",
    "how_step_5",
  ];
  howToEl.innerHTML = steps
    .map((key, i) => `<li><strong>${i + 1}.</strong> ${escapeHtml(t(key, locale))}</li>`)
    .join("");
}

/** Wires the About dialog. `send` posts a message to the plugin backend. */
export function initAbout(send: (message: Record<string, unknown>) => void) {
  aboutVersionEl.textContent = PLUGIN_VERSION;
  syncAboutDate(state.locale);

  aboutButtonEl.addEventListener("click", () => {
    aboutDialogEl.showModal();
    aboutCloseButtonEl.focus();
  });

  aboutCloseButtonEl.addEventListener("click", () => {
    aboutDialogEl.close();
    aboutButtonEl.focus();
  });

  aboutDialogEl.addEventListener("click", (e: MouseEvent) => {
    if (e.target === aboutDialogEl) {
      aboutDialogEl.close();
      aboutButtonEl.focus();
    }
  });

  aboutDialogEl.querySelectorAll<HTMLButtonElement>(".about-link[data-url]").forEach((btn) => {
    btn.addEventListener("click", () => {
      send({ type: "open-url", url: btn.dataset.url! });
    });
  });
}
