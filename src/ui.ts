import { guideText } from "./shared/guide-i18n";
import { LOCALE_LABELS, SUPPORTED_LOCALES, t, type Locale } from "./shared/i18n";
import { numericPurpose } from "./shared/naming";
import { formatPlanError } from "./shared/plan-errors";
import { buildTokenTree, exportFileInfo, formatTokens, type ExportFormat } from "./ui/export-tokens";
import { initAbout, renderHowToUse, renderWhatsNew } from "./ui/ui-about";
import { requestPageScan, requestSelectedCreation, scheduleImpactPreview, sendPluginMessage, setBusy, showToast, syncCreateActions, syncWindowToggleLabel } from "./ui/ui-actions";
import { initAudit } from "./ui/ui-audit";
import { hooks } from "./ui/ui-cards";
import { actionTargetEls, autoScanSelectionEl, backButtonEl, collectionSelectEl, colorAliasEnabledEl, colorToleranceEl, createApplyButtonEl, createButtonEl, exportButtonEl, exportFormatEl, generateButtonEl, gridBaseUnitSelectEl, gridCustomStepsEl, gridEnabledEl, gridSnapModeSelectEl, guideResultEl, guideSections, guideStatusEl, localeSelectEl, matchExistingEl, modeNameEl, modeSelectEl, namingModeEl, newCollectionNameEl, newModeNameEl, nextButtonEl, primitiveStyleEl, repeatedOnlyEl, review, scaleSnapEl, scanButtonEl, scanPageButtonEl, searchEl, selectAllVisibleEl, selectNoneVisibleEl, state, statusTextEl, step1IndicatorEl, step2IndicatorEl, step3IndicatorEl, step4IndicatorEl, summaryEl, tabButtonEls, windowToggleButtonEl, type ActiveTab } from "./ui/ui-context";
import { getCollectionName, getModeName, persistPrefs, renderCollectionOptions, renderModeOptions, syncNamingOptions, updateCollectionVisibility, updateGridBaseUnitVisibility, updateGridConfigVisibility, updateGridCustomStepsVisibility, updateModeVisibility } from "./ui/ui-destination";
import { downloadText } from "./ui/ui-dom";
import { applyTranslations, detectLocale, setLocale } from "./ui/ui-locale";
import { listenForBackend } from "./ui/ui-messages";
import { computeAliasPreview, snappedValue } from "./ui/ui-options";
import { initPresets, syncSegments } from "./ui/ui-presets";
import { getGuideItems, render } from "./ui/ui-render";
import { hasResults, setActiveTab, setScopeIncluded, stepTo, syncStepUI, updateReviewCount } from "./ui/ui-wizard";

SUPPORTED_LOCALES.forEach((loc) => {
  if (Array.from(localeSelectEl.children).some(option => (option as HTMLOptionElement).value === loc)) return;
  const option = document.createElement("option");
  option.value = loc;
  option.textContent = LOCALE_LABELS[loc];
  localeSelectEl.appendChild(option);
});

localeSelectEl.addEventListener("change", () => {
  setLocale(localeSelectEl.value as Locale);
  persistPrefs();
});

nextButtonEl.addEventListener("click", () => {
  if (state.currentStep < 3) {
    stepTo((state.currentStep + 1) as 2 | 3);
  }
});

backButtonEl.addEventListener("click", () => {
  if (state.currentStep > 1) {
    stepTo((state.currentStep - 1) as 1 | 2 | 3);
  }
});

// Step indicator navigation

[step1IndicatorEl, step2IndicatorEl, step3IndicatorEl, step4IndicatorEl].forEach((el) => {
  const activate = () => {
    if (state.busy) return;
    const step = Number(el.dataset.step) as 1 | 2 | 3 | 4;
    if (step === 1 || hasResults()) {
      stepTo(step);
    }
  };
  el.addEventListener("click", activate);
  el.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      activate();
    }
  });
});

// Tabs

tabButtonEls.forEach((btn, index) => {
  btn.addEventListener("click", () => {
    setActiveTab(btn.dataset.tab as ActiveTab);
    btn.focus();
  });
  btn.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = tabButtonEls[(index + 1) % tabButtonEls.length];
      next.focus();
      setActiveTab(next.dataset.tab as ActiveTab);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = tabButtonEls[(index - 1 + tabButtonEls.length) % tabButtonEls.length];
      prev.focus();
      setActiveTab(prev.dataset.tab as ActiveTab);
    } else if (e.key === "Home") {
      e.preventDefault();
      tabButtonEls[0].focus();
      setActiveTab(tabButtonEls[0].dataset.tab as ActiveTab);
    } else if (e.key === "End") {
      e.preventDefault();
      tabButtonEls[tabButtonEls.length - 1].focus();
      setActiveTab(tabButtonEls[tabButtonEls.length - 1].dataset.tab as ActiveTab);
    }
  });
});

scanButtonEl.addEventListener("click", () => {
  setBusy(true, "scan", t("backend_scanning", state.locale));
  summaryEl.textContent = "";
  sendPluginMessage({ type: "scan-selection", scope: "selection", locale: state.locale, namingMode: namingModeEl.value });
});

scanPageButtonEl.addEventListener("click", () => requestPageScan(false));

generateButtonEl.addEventListener("click", () => {
  let guideItems;
  try { guideItems = getGuideItems(); }
  catch (error) { showToast("error", formatPlanError(error, state.locale)); return; }
  guideResultEl.replaceChildren();
  guideStatusEl.textContent = guideText("fonts", state.locale);
  setBusy(true);
  const colorItems = guideItems.filter(i => i.group === "colors" && guideSections.has("colors"));

  const sizeItems = guideItems.filter(i => i.group === "sizes" && guideSections.has(numericPurpose(i.category) === "radius" ? "radius" : "spacing"));

  sendPluginMessage({
    type: "generate-design-system",
    locale: state.locale,
    colorItems,
    colorStyles: state.colorStyles.filter((s) => s.include && guideSections.has("colors")).map((s) => ({ name: s.name, value: s.value })),
    textStyles: state.textStyles.filter((s) => s.include && guideSections.has("typography")).map((s) => ({
      name: s.name,
      signature: {
        fontName: s.signature.fontName,
        fontSize: s.signature.fontSize,
        lineHeight: s.signature.lineHeight
      }
    })),
    sizeItems,
    effectStyles: state.effectStyles.filter((s) => s.include && guideSections.has("effects")).map((s) => ({ name: s.name, effects: s.effects }))
  });
});

createButtonEl.addEventListener("click", () => {
  requestSelectedCreation(false);
});

document.getElementById("emptyReviewButton")!.addEventListener("click", () => { if (!state.busy) stepTo(2); });

createApplyButtonEl.addEventListener("click", () => {
  requestSelectedCreation(true);
});

initPresets();

initAudit(showToast);

exportButtonEl.addEventListener("click", () => {
  persistPrefs();
  const exportItems = state.items.filter((item) => item.include).map(item => {
    const alias = computeAliasPreview(item);
    return { ...item, value: snappedValue(item), primitiveName: alias ?? item.name };
  });

  if (exportItems.length === 0) {
    showToast("warning", t("toast_no_export", state.locale));
    return;
  }

  const format = (exportFormatEl.value as ExportFormat) || "json";
  let tokens: ReturnType<typeof buildTokenTree>;
  try { tokens = buildTokenTree(exportItems); }
  catch (error) { showToast("error", error instanceof Error ? error.message : String(error)); return; }

  const text = formatTokens(tokens, format, {
    collection: getCollectionName(),
    mode: getModeName() || "Base",
    exportedAt: new Date().toISOString(),
    total: exportItems.length
  });
  const { filename, mime } = exportFileInfo(getCollectionName(), format);
  downloadText(filename, mime, text);
  showToast("success", t("toast_exported", state.locale, { count: exportItems.length, filename }));
});

windowToggleButtonEl.addEventListener("click", () => {
  state.isMaximized = !state.isMaximized;
  syncWindowToggleLabel();
  sendPluginMessage({
    type: "resize-window",
    mode: state.isMaximized ? "maximized" : "default"
  });
});

searchEl.addEventListener("input", () => {
  if (review.searchTimer !== undefined) window.clearTimeout(review.searchTimer);
  review.searchTimer = window.setTimeout(() => { review.searchTimer = undefined; render(); }, 180);
});

// ── Pref listeners ────────────────────────────────────────────────────────────

repeatedOnlyEl.addEventListener("change", () => {
  persistPrefs();
  render();
});

autoScanSelectionEl.addEventListener("change", persistPrefs);

collectionSelectEl.addEventListener("change", () => {
  updateCollectionVisibility();
  renderModeOptions();
  persistPrefs();
});

newCollectionNameEl.addEventListener("change", persistPrefs);

modeSelectEl.addEventListener("change", () => {
  updateModeVisibility();
  persistPrefs();
});

newModeNameEl.addEventListener("change", persistPrefs);

gridEnabledEl.addEventListener("change", () => {
  updateGridConfigVisibility();
  persistPrefs();
  render();
});

gridSnapModeSelectEl.addEventListener("change", () => {
  updateGridBaseUnitVisibility();
  persistPrefs();
  render();
});

gridBaseUnitSelectEl.addEventListener("change", () => {
  updateGridCustomStepsVisibility();
  persistPrefs();
  render();
});

gridCustomStepsEl.addEventListener("change", () => {
  persistPrefs();
  render();
});

namingModeEl.addEventListener("change", () => {
  syncNamingOptions(); persistPrefs();
  if (hasResults()) {
    setBusy(true, "scan");
    sendPluginMessage({ type: "scan-selection", locale: state.locale, namingMode: namingModeEl.value });
  }
});

syncNamingOptions();

colorAliasEnabledEl.addEventListener("change", () => {
  persistPrefs();
  render();
});

scaleSnapEl.addEventListener("change", () => { persistPrefs(); render(); scheduleImpactPreview(); });

matchExistingEl.addEventListener("change", () => { persistPrefs(); scheduleImpactPreview(); });

primitiveStyleEl.addEventListener("change", () => { persistPrefs(); render(); scheduleImpactPreview(); });

colorToleranceEl.addEventListener("change", () => {
  persistPrefs();
  render();
  scheduleImpactPreview();
});

actionTargetEls.forEach((input) => {
  input.addEventListener("change", () => { syncCreateActions(); scheduleImpactPreview(); });
});

initAbout(sendPluginMessage);
listenForBackend();

hooks.scheduleImpactPreview = scheduleImpactPreview;

hooks.render = render;

hooks.syncCreateActions = syncCreateActions;

hooks.updateReviewCount = updateReviewCount;

// ── Init ──────────────────────────────────────────────────────────────────────

state.locale = detectLocale();

document.documentElement.lang = state.locale === "pt-BR" ? "pt" : state.locale;

localeSelectEl.value = state.locale;

applyTranslations(state.locale);

renderWhatsNew(state.locale);

renderHowToUse(state.locale);
// Every new session starts with the default destination. Populate immediately,
// then preserve the user's current choice when Figma returns its collections.

renderCollectionOptions();

sendPluginMessage({ type: "load-prefs" });

syncWindowToggleLabel();

statusTextEl.textContent = t("status_ready", state.locale);

syncCreateActions();

syncSegments();

syncStepUI();

selectAllVisibleEl.addEventListener("click", () => setScopeIncluded(true));

selectNoneVisibleEl.addEventListener("click", () => setScopeIncluded(false));

// ── Card builders ─────────────────────────────────────────────────────────────

// ── Utility ───────────────────────────────────────────────────────────────────

document.getElementById("modeBaseButton")!.addEventListener("click", () => sendPluginMessage({ type: "set-mode-base" }));

document.getElementById("modeApplyButton")!.addEventListener("click", () => sendPluginMessage({ type: "apply-mode-values", modeName: modeNameEl.value }));
