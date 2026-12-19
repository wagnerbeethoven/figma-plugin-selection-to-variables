import { reconcileReview, matchesSearch } from "./ui/review";
import { buildVariablePlan } from "./shared/variable-plan";
import { formatPlanError } from "./shared/plan-errors";
import { guideText } from "./shared/guide-i18n";
import { migrateNamePrefix, numericPurpose, type NamingMode } from "./shared/naming";

function finishScan(requestId = requests.activeScan) {
  if (requestId === undefined || requestId !== requests.activeScan) return;
  requests.pending.delete(requestId);
  requests.activeScan = undefined;
  if (requests.scanRecoveryTimer !== undefined) window.clearTimeout(requests.scanRecoveryTimer);
  requests.scanRecoveryTimer = undefined;
  if (!requests.pending.size) setBusy(false);
}
import { buildAuditReport, consistencyScore } from "./ui/audit";
import { buildTokenTree, exportFileInfo, formatTokens, type ExportFormat } from "./ui/export-tokens";
import { type Locale, SUPPORTED_LOCALES, LOCALE_LABELS, t } from "./shared/i18n";
import { escapeHtml, rgbaToHex } from "./ui/ui-format";
import { downloadText } from "./ui/ui-dom";
import { renderRoleSuggestions } from "./ui/ui-roles";
import { renderPagedTable, renderPreviewEntries, type TableCell } from "./ui/ui-preview";
import { initAudit, renderAuditReport } from "./ui/ui-audit";
import { initPresets, syncPresetSelect, syncSegments } from "./ui/ui-presets";
import { initAbout, renderHowToUse, renderWhatsNew, syncAboutDate } from "./ui/ui-about";
import { buildColorStyleCard, buildEffectStyleCard, buildTextStyleCard, groupItemsByType, hooks, renderGroupInto, renderPagedList, syncReviewCheckboxes } from "./ui/ui-cards";
import { computeAliasPreview, getColorTolerance, getGridConfig, getPlanOptions, snappedValue } from "./ui/ui-options";
import { clusterColors, type ColorValue, type SnapMode } from "./shared/shared";


import { primitiveStyleEl, preview, requests, review, actionTargetEls, advancedOptionsEl, autoScanSelectionEl, backButtonEl, collectionSelectEl, colorAliasEnabledEl, colorToleranceEl, colorsItemsEl, colorsStylesEl, createApplyButtonEl, createButtonEl, creationEmptyEl, designGuidePanelEl, effectsStylesEl, exportButtonEl, exportFormatEl, generateButtonEl, gridBaseUnitFieldEl, gridBaseUnitSelectEl, gridConfigRowEl, gridCustomStepsEl, gridEnabledEl, gridSnapModeSelectEl, guideResultEl, guideSections, guideStatusEl, localeSelectEl, matchExistingEl, modeSelectEl, namingHelpEl, namingModeEl, newCollectionNameEl, newModeNameEl, nextButtonEl, previewEl, repeatedOnlyEl, resultEl, reviewCountEl, scaleSnapEl, scanButtonEl, scanPageButtonEl, searchEl, selectAllVisibleEl, selectNoneVisibleEl, sizesItemsEl, state, statusDotEl, statusTextEl, step1IndicatorEl, step2IndicatorEl, step3IndicatorEl, step4IndicatorEl, stepPanel1El, stepPanel2El, stepPanel3El, stepPanel4El, summaryEl, tabButtonEls, tabColorsEl, tabEffectsEl, tabPanelEls, tabSizesEl, tabTypographyEl, toastEl, typographyDiagnosticsEl, typographyItemsEl, typographyStylesEl, windowToggleButtonEl, type ActionTarget, type ActiveTab, type ToastLevel, type UiColorStyle, type UiEffectStyle, type UiItem, type UiPrefs, type UiTextStyle } from "./ui/ui-context";


// ── i18n ──────────────────────────────────────────────────────────────────────
function detectLocale(): Locale {
  const lang = navigator.language.toLowerCase();
  if (lang === "pt-br" || lang.startsWith("pt")) return "pt-BR";
  if (lang.startsWith("es")) return "es";
  return "en";
}

function applyTranslations(locale: Locale) {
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

function setLocale(locale: Locale) {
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

// ── Wizard navigation ─────────────────────────────────────────────────────────
function stepTo(n: 1 | 2 | 3 | 4) {
  state.currentStep = n;
  syncStepUI();
  const panel = document.getElementById(`stepPanel${n}`);
  panel?.setAttribute("tabindex", "-1");
  // Give the focused panel a name so screen readers announce which step opened.
  panel?.setAttribute("role", "region");
  const stepLabel = document.getElementById(`step${n}Indicator`)?.getAttribute?.("aria-label");
  if (stepLabel) panel?.setAttribute("aria-label", stepLabel);
  panel?.focus();
  if (n === 3) requestImpactPreview();
}

function hasResults(): boolean {
  return (
    state.items.length > 0 ||
    state.textStyles.length > 0 ||
    state.colorStyles.length > 0 ||
    state.effectStyles.length > 0
  );
}

function syncStepUI() {
  const { currentStep } = state;

  // Panels
  stepPanel1El.dataset.active = currentStep === 1 ? "true" : "false";
  stepPanel2El.dataset.active = currentStep === 2 ? "true" : "false";
  stepPanel3El.dataset.active = currentStep === 3 ? "true" : "false";
  stepPanel4El.dataset.active = currentStep === 4 ? "true" : "false";

  // Indicator dots (steps 1-3 numbered, step 4 always shows *)
  const indicators = [step1IndicatorEl, step2IndicatorEl, step3IndicatorEl, step4IndicatorEl];
  indicators.forEach((el, i) => {
    const step = (i + 1) as 1 | 2 | 3 | 4;
    const dot = el.querySelector(".step-dot") as HTMLElement;
    if (step === 4) {
      // Design Guide: always show palette emoji, state still changes for styling
      el.dataset.state = step < currentStep ? "done" : step === currentStep ? "active" : "pending";
    } else if (step < currentStep) {
      el.dataset.state = "done";
      dot.textContent = "✓";
    } else if (step === currentStep) {
      el.dataset.state = "active";
      dot.textContent = String(step);
    } else {
      el.dataset.state = "pending";
      dot.textContent = String(step);
    }

    if (step === currentStep) {
      el.setAttribute("aria-current", "step");
    } else {
      el.removeAttribute("aria-current");
    }

    // Steps 2-3 locked until scan; step 4 locked until scan too
    const locked = state.busy || (step > 1 && !hasResults());
    if (locked) {
      el.setAttribute("aria-disabled", "true");
      el.setAttribute("tabindex", "-1");
    } else {
      el.removeAttribute("aria-disabled");
      el.setAttribute("tabindex", state.busy ? "-1" : "0");
    }
  });

  // Step indicator click affordance
  const has = hasResults();
  step1IndicatorEl.style.opacity = "1";
  step2IndicatorEl.style.opacity = has ? "1" : "0.4";
  step3IndicatorEl.style.opacity = has ? "1" : "0.4";
  step4IndicatorEl.style.opacity = has ? "1" : "0.4";

  // Footer buttons
  backButtonEl.style.display = currentStep > 1 ? "" : "none";
  nextButtonEl.style.display = currentStep < 3 ? "" : "none";
  createButtonEl.style.display = currentStep === 3 ? "" : "none";
  createApplyButtonEl.style.display = currentStep === 3 ? "" : "none";
  generateButtonEl.style.display = currentStep === 4 ? "" : "none";
  generateButtonEl.disabled = state.busy || !hasResults();

  // Next disabled until scan done
  if (currentStep === 1) {
    nextButtonEl.disabled = state.busy || !hasResults();
  } else {
    nextButtonEl.disabled = state.busy;
  }

  // Update tab counts
  updateTabCounts();
  renderDesignGuide();
}

/** Items and styles shown in the active tab after the search and "repeated only" filters. */
function reviewScope(): Array<{ include: boolean }> {
  const query = searchEl.value;
  const items = state.items.filter(item => (!repeatedOnlyEl.checked || item.occurrences > 1) && matchesSearch(item, query));
  const styles = <T extends { include: boolean; name: string; category?: string; sources?: string[] }>(list: T[]) => list.filter(style => matchesSearch(style, query));
  switch (state.activeTab) {
    case "colors": return [...items.filter(i => i.group === "colors"), ...styles(state.colorStyles)];
    case "typography": return [...items.filter(i => i.group === "texts"), ...styles(state.textStyles)];
    case "sizes": return items.filter(i => i.group === "sizes");
    default: return styles(state.effectStyles);
  }
}

function updateTargetCounts() {
  const counts: Record<string, number> = {
    variables: state.items.filter(i => i.include).length,
    "text-styles": state.textStyles.filter(i => i.include).length,
    "color-styles": state.colorStyles.filter(i => i.include).length,
    "effect-styles": state.effectStyles.filter(i => i.include).length,
  };
  document.querySelectorAll<HTMLElement>("[data-count-for]").forEach(el => {
    const n = counts[el.dataset.countFor ?? ""] ?? 0;
    el.textContent = n > 0 ? String(n) : "";
  });
}

function updateReviewCount() {
  updateTargetCounts();
  const scope = reviewScope();
  reviewCountEl.textContent = scope.length === 0 ? "" : t("review_included", state.locale, { included: scope.filter(i => i.include).length, total: scope.length });
  selectAllVisibleEl.disabled = selectNoneVisibleEl.disabled = scope.length === 0;
}

function setScopeIncluded(include: boolean) {
  reviewScope().forEach(entry => { entry.include = include; });
  syncReviewCheckboxes();
  scheduleImpactPreview();
}

function updateTabCounts() {
  const visibleItems = state.items.filter(item => (!repeatedOnlyEl.checked || item.occurrences > 1) && matchesSearch(item, searchEl.value));

  const colorCount = visibleItems.filter((i) => i.group === "colors").length + state.colorStyles.length;
  const typographyCount = visibleItems.filter((i) => i.group === "texts").length + state.textStyles.length;
  const sizesCount = visibleItems.filter((i) => i.group === "sizes").length;
  const effectsCount = state.effectStyles.length;

  const loc = state.locale;
  const fmt = (key: string, n: number) => `${t(key, loc)}${n > 0 ? ` (${n})` : ""}`;
  tabColorsEl.textContent = fmt("tab_colors", colorCount);
  tabTypographyEl.textContent = fmt("tab_typography", typographyCount);
  tabSizesEl.textContent = fmt("tab_sizes", sizesCount);
  tabEffectsEl.textContent = fmt("tab_effects", effectsCount);
}

function setActiveTab(tab: ActiveTab) {
  state.activeTab = tab;
  tabButtonEls.forEach((btn) => {
    const isActive = btn.dataset.tab === tab;
    btn.dataset.active = isActive ? "true" : "false";
    btn.setAttribute("aria-selected", isActive ? "true" : "false");
    btn.setAttribute("tabindex", isActive ? "0" : "-1");
  });
  tabPanelEls.forEach((panel) => {
    panel.dataset.active = panel.dataset.tab === tab ? "true" : "false";
  });
  render();
}

// ── Event listeners ───────────────────────────────────────────────────────────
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

function requestPageScan(confirmed: boolean) {
  setBusy(true, "scan", t("backend_scanning", state.locale));
  summaryEl.textContent = "";
  sendPluginMessage({ type: "scan-selection", scope: "page", confirmed, locale: state.locale, namingMode: namingModeEl.value });
}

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


function getGuideItems() {
  const byId = new Map(state.items.map(item => [item.id, item]));
  return buildVariablePlan(state.items.filter(i => (i.group === "colors" && guideSections.has("colors")) || (i.group === "sizes" && ["spacing", "radius"].includes(numericPurpose(i.category)) && guideSections.has(numericPurpose(i.category)))), getPlanOptions(), [], []).map(entry => ({ ...entry.item, group: byId.get(entry.item.id)!.group, category: entry.item.category ?? "", name: entry.name, value: entry.value, primitiveName: entry.rootName }));
}

/** A color shows a swatch and its hex; a number shows px; anything else is printed as is. */
function guideValueCell(value: unknown): TableCell {
  if (typeof value === "number") return value + "px";
  const color = value as { r?: unknown; g?: unknown; b?: unknown; a?: unknown } | null;
  if (color && typeof color === "object" && typeof color.r === "number" && typeof color.g === "number" && typeof color.b === "number") {
    const rgba = { r: color.r, g: color.g, b: color.b, a: typeof color.a === "number" ? color.a : 1 };
    const cell = document.createElement("span");
    const swatch = document.createElement("span"); swatch.className = "swatch"; swatch.style.background = `rgba(${Math.round(rgba.r * 255)},${Math.round(rgba.g * 255)},${Math.round(rgba.b * 255)},${rgba.a})`;
    cell.append(swatch, document.createTextNode(rgbaToHex(rgba)));
    return cell;
  }
  return JSON.stringify(value);
}

function renderDesignGuide() {
  if (state.currentStep !== 4) return;
  const focusedId = designGuidePanelEl.contains(document.activeElement) ? document.activeElement?.id : undefined;
  const previewOpen = designGuidePanelEl.querySelector<HTMLDetailsElement>("details")?.open ?? false;
  designGuidePanelEl.replaceChildren();
  const note = document.createElement("p"); note.className = "summary-text"; note.textContent = t("guide_note", state.locale); designGuidePanelEl.append(note);
  let items: ReturnType<typeof getGuideItems> = [];
  let valid = true;
  try { items = getGuideItems(); }
  catch (error) { note.textContent = t("guide_invalid", state.locale) + " " + formatPlanError(error, state.locale); valid = false; }
  const reviewed = state.items.filter(i => i.include);
  const counts: Record<string, number> = {
    colors: reviewed.filter(i => i.group === "colors").length + state.colorStyles.filter(i => i.include).length,
    typography: state.textStyles.filter(i => i.include).length,
    spacing: reviewed.filter(i => i.group === "sizes" && numericPurpose(i.category) === "spacing").length,
    radius: reviewed.filter(i => i.group === "sizes" && numericPurpose(i.category) === "radius").length,
    effects: state.effectStyles.filter(i => i.include).length
  };
  for (const [section, count] of Object.entries(counts)) {
    const label = document.createElement("label"); label.className = "toggle";
    const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = guideSections.has(section); checkbox.disabled = state.busy || count === 0;
    checkbox.id = `guide-section-${section}`;
    checkbox.addEventListener("change", () => { if (checkbox.checked) guideSections.add(section); else guideSections.delete(section); renderDesignGuide(); });
    label.append(checkbox, document.createTextNode(`${t("guide_" + section, state.locale)} (${count})`)); designGuidePanelEl.append(label);
  }
  const details = document.createElement("details"), summary = document.createElement("summary"); details.className = "disclosure"; summary.textContent = t("guide_preview", state.locale); details.append(summary);
  details.id = "guide-preview";
  const list = document.createElement("div"); list.className = "guide-table";
  let populated = false;
  details.addEventListener("toggle", () => {
  if (!details.open || populated) return;
  populated = true;
  const rows: TableCell[][] = [];
  for (const item of items.filter(i => guideSections.has(i.group === "colors" ? "colors" : numericPurpose(i.category)))) {
    rows.push([item.name, guideValueCell(item.value), item.primitiveName ?? ""]);
  }
  for (const [section, styles] of [["colors", state.colorStyles], ["typography", state.textStyles], ["effects", state.effectStyles]] as const) {
    if (!guideSections.has(section)) continue;
    for (const style of styles.filter(s => s.include)) {
      rows.push([style.name, t("guide_" + section, state.locale), ""]);
    }
  }
  renderPagedTable(list, [t("guide_col_token", state.locale), t("guide_col_value", state.locale), t("guide_col_primitive", state.locale)], rows);
  });
  details.append(list); designGuidePanelEl.append(details);
  details.open = previewOpen;
  if (focusedId) document.getElementById(focusedId)?.focus();
  generateButtonEl.disabled = state.busy || !valid || !Object.entries(counts).some(([section, count]) => guideSections.has(section) && count > 0);
}

createButtonEl.addEventListener("click", () => {
  requestSelectedCreation(false);
});
document.getElementById("emptyReviewButton")!.addEventListener("click", () => { if (!state.busy) stepTo(2); });

createApplyButtonEl.addEventListener("click", () => {
  requestSelectedCreation(true);
});


/** Consistency score the selection would have after applying the current options. */
function projectedScore(): number | null {
  const tolerance = getColorTolerance();
  const included = state.items.filter(item => item.include);
  const absorbed = clusterColors(
    included.filter(item => item.type === "COLOR").map(item => ({ id: item.id, value: item.value as ColorValue, weight: item.occurrences ?? 1 })),
    tolerance
  );
  const projected = included.filter(item => !absorbed.has(item.id)).map(item => ({ ...item, value: snappedValue(item) }));
  return consistencyScore(buildAuditReport(projected, 4, state.colorStyles.map(s => ({ name: s.name, value: s.value })), state.contrast));
}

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

// ── Plugin message handler ────────────────────────────────────────────────────
const messageHandlers: Record<string, (message: any) => void> = {
  "guide-progress"(message) {
    if (!requests.pending.has(message.requestId)) return;
    guideStatusEl.textContent = message.message; return;
  },
  "guide-summary"(message) {
    if (!requests.pending.has(message.requestId)) return;
    guideStatusEl.textContent = "";
    const summary = document.createElement("p"); summary.textContent = guideText(message.failed ? "failed" : "result", state.locale, { count: message.count }); guideResultEl.append(summary);
    if (Array.isArray(message.missingFonts) && message.missingFonts.length) {
      const title = document.createElement("p"); title.textContent = guideText("missing", state.locale); guideResultEl.append(title);
      const list = document.createElement("ul");
      for (const font of message.missingFonts) { const li = document.createElement("li"); li.textContent = font; list.append(li); }
      guideResultEl.append(list);
    }
    return;
  },
  "creation-preview"(message) {
    if (message.requestId !== preview.requestId) return;
    clearPreviewRecovery();
    preview.valid = !message.error;
    preview.entryCount = message.error ? undefined : message.entries.length;
    previewEl.replaceChildren();
    if (message.error) { showPreviewRecovery(formatPlanError(message.errorDetail ?? message.error, state.locale)); }
    else {
      renderPreviewEntries(message.entries);
    }
    syncCreateActions(); return;
  },
  "mode-base-set"(message) { modeStatusEl.textContent = t("mode_base_set", state.locale, message); return; },
  "mode-values-result"(message) {
    modeStatusEl.textContent = message.error ? t(message.error, state.locale) : t("mode_result", state.locale, message);
    return;
  },
  "journal-state"(message) {
    document.getElementById("undoApplyNotice")?.remove();
    if (message.count > 0) {
      const undo = document.createElement("button");
      undo.id = "undoApplyButton"; undo.className = "btn-ghost btn-auto";
      undo.textContent = t("btn_undo_apply", state.locale, { count: message.count });
      undo.addEventListener("click", () => { undo.disabled = true; sendPluginMessage({ type: "undo-application" }); });
      const notice = document.createElement("div"); notice.className = "undo-notice"; notice.id = "undoApplyNotice";
      const text = document.createElement("span"); text.textContent = t("undo_notice", state.locale, { count: message.count });
      notice.append(text, undo); resultEl.append(notice);
    }
    return;
  },
  "undo-result"(message) {
    const p = document.createElement("p"); p.textContent = t("undo_result", state.locale, message); resultEl.append(p); return;
  },
  "creation-summary"(message) {
    renderResultCard(message); return;
  },
  "operation-complete"(message) {
    if (message.requestId === requests.activeScan) finishScan(message.requestId);
    if (!requests.pending.has(message.requestId)) return;
    if (Array.isArray(message.failures) && message.failures.length) {
      const details = document.createElement("details"); details.className = "disclosure"; details.open = true;
      const title = document.createElement("summary"); title.textContent = t("application_failures", state.locale, {count:message.failures.length}); details.append(title);
      const list = document.createElement("ul");
      message.failures.forEach((failure: {target:string;field:string;reason:string}) => {const li=document.createElement("li");li.textContent=`${failure.target} · ${failure.field}: ${failure.reason}`;list.append(li);});
      details.append(list); resultEl.append(details);
    }
    requests.pending.delete(message.requestId);
    if (!requests.pending.size) { setBusy(false); scheduleImpactPreview(); }
    return;
  },
  "scan-large"(message) {
    finishScan(typeof message.requestId === "number" ? message.requestId : requests.activeScan);
    summaryEl.replaceChildren();
    const text = document.createElement("span"); text.textContent = t("scan_large_warning", state.locale, { layers: message.layers });
    const proceed = document.createElement("button"); proceed.className = "btn-ghost btn-auto"; proceed.textContent = t("scan_large_proceed", state.locale);
    proceed.addEventListener("click", () => requestPageScan(true));
    summaryEl.append(text, document.createTextNode(" "), proceed);
    return;
  },
  "scan-result"(message) {
    // A scan response is itself proof that the read-only operation has ended.
    // The fallback also supports a running backend from an older plugin build.
    finishScan(typeof message.requestId === "number" ? message.requestId : requests.activeScan);
    const hasRepeatedItems = message.repeatedCount > 0;
    state.forcedShowAll = !hasRepeatedItems;
    const reviewKey = (item: UiItem) => item.bindings?.map(binding => [binding.nodeId, binding.field, binding.paintIndex ?? ""].join(":")).sort().join("|") || item.id;
    // In semantic naming, text content starts unchecked: hundreds of interface strings are rarely useful as tokens.
    const semanticNaming = namingModeEl.value === "semantic";
    const modeChanged = lastScannedNaming !== undefined && lastScannedNaming !== namingModeEl.value;
    state.items = reconcileReview(message.items as UiItem[], state.items, reviewKey, item => !(semanticNaming && item.type === "STRING"),
      modeChanged ? name => migrateNamePrefix(name, namingModeEl.value as NamingMode) : undefined);
    lastScannedNaming = namingModeEl.value;
    state.colorStyles = reconcileReview(Array.isArray(message.colorStyles) ? message.colorStyles : [], state.colorStyles, (item: UiColorStyle) => item.key);
    state.effectStyles = reconcileReview(Array.isArray(message.effectStyles) ? message.effectStyles : [], state.effectStyles, (item: UiEffectStyle) => item.key);
    state.textStyles = reconcileReview(Array.isArray(message.textStyles) ? message.textStyles : [], state.textStyles, (item: UiTextStyle) => item.key);
    const changedCount = state.items.filter(item => item.changed).length;
    if (changedCount) showToast("warning", t("review_changed", state.locale, {count:changedCount}));
    scheduleImpactPreview();
    state.textStyleDiagnostics = message.textStyleDiagnostics ?? state.textStyleDiagnostics;
    state.contrast = message.contrast;
    state.selectionCount = message.selectionCount;
    state.repeatedCount = message.repeatedCount;
    state.selectedNodeTypes = Array.isArray(message.selectedNodeTypes) ? message.selectedNodeTypes : [];
    state.acceptedNodeTypes = Array.isArray(message.acceptedNodeTypes) ? message.acceptedNodeTypes : [];

    if (!hasRepeatedItems && repeatedOnlyEl.checked) {
      repeatedOnlyEl.checked = false;
      showToast("info", t("toast_no_repeated", state.locale));
    }

    render();

    // Auto-advance to first tab with content
    if (hasResults() && state.currentStep === 1) {
      const colorCount = state.items.filter((i) => i.group === "colors").length + state.colorStyles.length;
      const typographyCount = state.items.filter((i) => i.group === "texts").length + state.textStyles.length;
      const sizesCount = state.items.filter((i) => i.group === "sizes").length;
      if (colorCount > 0) setActiveTab("colors");
      else if (typographyCount > 0) setActiveTab("typography");
      else if (sizesCount > 0) setActiveTab("sizes");
      else setActiveTab("effects");
      stepTo(2);
    }
    return;
  },
  "text-styles-result"(message) {
    state.textStyles = Array.isArray(message.textStyles)
      ? message.textStyles.map((s: UiTextStyle) => ({ ...s, include: s.include ?? true }))
      : [];
    state.textStyleDiagnostics = message.textStyleDiagnostics ?? state.textStyleDiagnostics;
    render();
    return;
  },
  "color-styles-result"(message) {
    state.colorStyles = Array.isArray(message.colorStyles)
      ? message.colorStyles.map((s: UiColorStyle) => ({ ...s, include: s.include ?? true }))
      : [];
    render();
    return;
  },
  "effect-styles-result"(message) {
    state.effectStyles = Array.isArray(message.effectStyles)
      ? message.effectStyles.map((s: UiEffectStyle) => ({ ...s, include: s.include ?? true }))
      : [];
    render();
    return;
  },
  "prefs-loaded"(message) {
    applyPrefs(message.prefs as Partial<UiPrefs>);
    return;
  },
  "collections-loaded"(message) {
    state.collections = Array.isArray(message.collections) ? message.collections : [];
    renderCollectionOptions();
    return;
  },
  "backend-ready"() {
    showToast("info", t("toast_plugin_ready", state.locale));
    return;
  },
  "selection-updated"(message) {
    if (message.selectionCount === 0 && state.items.length === 0) {
      statusTextEl.textContent = t("status_nothing_selected", state.locale);
    }
    return;
  },
  "action-feedback"(message) {
    if (message.level === "error" && state.currentStep === 4) { const p = document.createElement("p"); p.textContent = message.message; guideResultEl.append(p); }
    if (message.level === "error") { const p=document.createElement("p");p.textContent=message.message;resultEl.append(p); }
    if (state.busy) statusTextEl.textContent = message.message as string;
    showToast(message.level as ToastLevel, message.message as string);
    if (message.level === "error") {
      statusTextEl.textContent = t("status_something_wrong", state.locale);
    }
  },
};

window.addEventListener("message", (event: MessageEvent) => {
  const message = event.data.pluginMessage;
  // Own properties only: a message type such as "toString" must not reach Object.prototype.
  if (!message || !Object.prototype.hasOwnProperty.call(messageHandlers, message.type)) return;
  messageHandlers[message.type](message);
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

function syncNamingOptions() {
  const semantic = namingModeEl.value === "semantic";
  colorAliasEnabledEl.disabled = semantic;
  namingHelpEl.textContent = t(semantic ? "naming_semantic_help" : "naming_primitive_help", state.locale);
}
/** Naming style of the scan whose results are on screen; a change between scans migrates hand-edited names. */
let lastScannedNaming: string | undefined;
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

// ── Render ────────────────────────────────────────────────────────────────────
/** The report only depends on the scanned values, what is included, the cleanup options and the language, so search, tab and filter changes skip it. */
let lastAudit: { items: unknown; styles: unknown; contrast: unknown; key: string } | null = null;
function renderAuditIfChanged() {
  const key = [
    state.locale, getColorTolerance(), scaleSnapEl.checked, JSON.stringify(getGridConfig()), state.items.length, state.colorStyles.length,
    state.items.map(item => (item.include ? "1" : "0")).join(""),
  ].join("|");
  if (lastAudit && lastAudit.items === state.items && lastAudit.styles === state.colorStyles && lastAudit.contrast === state.contrast && lastAudit.key === key) return;
  lastAudit = { items: state.items, styles: state.colorStyles, contrast: state.contrast, key };
  renderAuditReport(hasResults(), projectedScore);
}

function render() {
  renderAuditIfChanged();
  if (review.searchTimer !== undefined) window.clearTimeout(review.searchTimer);
  review.searchTimer = undefined;
  renderTextStyleDiagnostics();
  updateTabCounts();
  updateReviewCount();

  const loc = state.locale;

  if (!hasResults()) {
    const emptyMsg = `<p class="empty">${t("empty_tokens", loc)}</p>`;
    colorsItemsEl.innerHTML = emptyMsg;
    colorsStylesEl.innerHTML = "";
    typographyItemsEl.innerHTML = emptyMsg;
    typographyStylesEl.innerHTML = "";
    sizesItemsEl.innerHTML = emptyMsg;
    effectsStylesEl.innerHTML = `<p class="empty">${t("empty_effects", loc)}</p>`;
    summaryEl.textContent = state.selectionCount > 0
      ? t("summary_no_tokens", loc, { nodes: state.selectionCount })
      : "";
    syncStepUI();
    return;
  }

  const reviewedItems = repeatedOnlyEl.checked
    ? state.items.filter((item) => item.occurrences > 1)
    : state.items;
  const visibleItems = reviewedItems.filter(item => matchesSearch(item, searchEl.value));

  const counts = visibleItems.reduce<Record<string, number>>((acc, item) => {
    acc[item.group] = (acc[item.group] || 0) + 1;
    return acc;
  }, {});

  const modeLabel = state.forcedShowAll
    ? t("summary_no_repeated_all", loc)
    : repeatedOnlyEl.checked
      ? t("summary_repeated_only", loc)
      : t("summary_all_tokens", loc);

  summaryEl.textContent = t("summary_scanned", loc, {
    nodes: state.selectionCount,
    tokens: visibleItems.length,
    colors: counts.colors || 0,
    texts: counts.texts || 0,
    sizes: counts.sizes || 0,
    mode: modeLabel
  });

  const grouped = groupItemsByType(visibleItems);

  // ── Colors tab ──
  colorsItemsEl.innerHTML = "";
  if (state.activeTab === "colors" && grouped.colors.length > 0) {
    renderRoleSuggestions(colorsItemsEl, state.items);
    renderGroupInto("colors", grouped.colors, colorsItemsEl);
  } else {
    colorsItemsEl.innerHTML = `<p class="empty">${t("empty_colors", loc)}</p>`;
  }
  colorsStylesEl.innerHTML = "";
  if (state.activeTab === "colors") renderPagedList(state.colorStyles.filter(item => matchesSearch(item, searchEl.value)), colorsStylesEl, buildColorStyleCard);

  // ── Typography tab ──
  typographyItemsEl.innerHTML = "";
  if (state.activeTab === "typography" && grouped.texts.length > 0) {
    if (namingModeEl.value === "semantic" && grouped.texts.some(item => item.type === "STRING" && !item.include)) {
      const hint = document.createElement("p"); hint.className = "summary-text"; hint.textContent = t("hint_strings_off", state.locale); typographyItemsEl.append(hint);
    }
    renderGroupInto("texts", grouped.texts, typographyItemsEl);
  }
  typographyStylesEl.innerHTML = "";
  if (state.activeTab === "typography" && state.textStyles.length > 0) {
    renderPagedList(state.textStyles.filter(item => matchesSearch(item, searchEl.value)), typographyStylesEl, buildTextStyleCard);
  } else if (grouped.texts.length === 0) {
    typographyItemsEl.innerHTML = `<p class="empty">${t("empty_typography", loc)}</p>`;
  }

  // ── Sizes tab ──
  sizesItemsEl.innerHTML = "";
  if (state.activeTab === "sizes" && grouped.sizes.length > 0) {
    renderGroupInto("sizes", grouped.sizes, sizesItemsEl);
  } else {
    sizesItemsEl.innerHTML = `<p class="empty">${t("empty_sizes", loc)}</p>`;
  }

  // ── Effects tab ──
  effectsStylesEl.innerHTML = "";
  if (state.activeTab === "effects" && state.effectStyles.length > 0) {
    renderPagedList(state.effectStyles.filter(item => matchesSearch(item, searchEl.value)), effectsStylesEl, buildEffectStyleCard);
  } else {
    effectsStylesEl.innerHTML = `<p class="empty">${t("empty_effects", loc)}</p>`;
  }

  if (searchEl.value.trim()) {
    const tokenGroup = state.activeTab === "typography" ? "texts" : state.activeTab;
    const styles = state.activeTab === "colors" ? state.colorStyles : state.activeTab === "typography" ? state.textStyles : state.activeTab === "effects" ? state.effectStyles : [];
    const found = visibleItems.some(item => item.group === tokenGroup) || styles.some(item => matchesSearch(item, searchEl.value));
    if (!found) {
      const container = state.activeTab === "colors" ? colorsItemsEl : state.activeTab === "typography" ? typographyItemsEl : state.activeTab === "sizes" ? sizesItemsEl : effectsStylesEl;
      const empty = document.createElement("p"); empty.className = "empty"; empty.textContent = t("search_empty", loc);
      container.replaceChildren(empty);
    }
  }
  syncStepUI();
}


// ── Group render ──────────────────────────────────────────────────────────────


selectAllVisibleEl.addEventListener("click", () => setScopeIncluded(true));
selectNoneVisibleEl.addEventListener("click", () => setScopeIncluded(false));


// ── Card builders ─────────────────────────────────────────────────────────────




// ── Utility ───────────────────────────────────────────────────────────────────

function persistPrefs() {
  scheduleImpactPreview();
  sendPluginMessage({
    type: "save-prefs",
    prefs: {
      collectionName: getCollectionName(),
      modeName: getModeName(),
      repeatedOnly: repeatedOnlyEl.checked,
      autoScanSelection: autoScanSelectionEl.checked,
      locale: state.locale,
      namingMode: namingModeEl.value as NamingMode,
      gridEnabled: gridEnabledEl.checked,
      gridSnapMode: (gridSnapModeSelectEl.value === "exact" ? "exact" : "grid") as SnapMode,
      gridBaseUnit: gridBaseUnitSelectEl.value,
      gridCustomSteps: gridCustomStepsEl.value,
      colorAliasEnabled: colorAliasEnabledEl.checked,
      colorTolerance: colorToleranceEl.value,
      scaleSnap: scaleSnapEl.checked,
      matchExisting: matchExistingEl.checked,
      primitiveStyle: primitiveStyleEl.value
    } as UiPrefs
  });
}

function setBusy(busy: boolean, action: "scan" | "create" | "create-apply" | null = null, label?: string) {
  state.busy = busy;
  document.querySelector(".content")?.setAttribute("aria-busy", String(busy));
  syncStepUI();

  scanButtonEl.disabled = busy;
  scanPageButtonEl.disabled = busy;
  createButtonEl.disabled = busy;
  createApplyButtonEl.disabled = busy;
  exportButtonEl.disabled = busy;
  generateButtonEl.disabled = busy || !hasResults();
  renderDesignGuide();
  namingModeEl.disabled = busy;
  actionTargetEls.forEach((input) => { input.disabled = busy; });

  const loc = state.locale;
  scanButtonEl.dataset.loading = busy && action === "scan" ? "true" : "false";
  createButtonEl.dataset.loading = busy && action === "create" ? "true" : "false";
  createApplyButtonEl.dataset.loading = busy && action === "create-apply" ? "true" : "false";
  generateButtonEl.dataset.loading = busy && state.currentStep === 4 ? "true" : "false";
  generateButtonEl.textContent = t(busy && state.currentStep === 4 ? "btn_generate_loading" : "btn_generate", loc);

  scanButtonEl.textContent = busy && action === "scan" ? t("btn_scan_loading", loc) : t("btn_scan", loc);
  createButtonEl.textContent = busy && action === "create" ? t("btn_create_loading", loc) : t("btn_create", loc);
  createApplyButtonEl.textContent = busy && action === "create-apply" ? t("btn_create_apply_loading", loc) : t("btn_create_apply", loc);

  if (busy) {
    statusDotEl.dataset.state = "busy";
    statusTextEl.textContent = label || t("status_ready", loc);
    nextButtonEl.disabled = true;
    return;
  }

  statusDotEl.dataset.state = "idle";
  statusTextEl.textContent = t("status_ready", state.locale);
  syncCreateActions();
  syncStepUI();
}

const modeNameEl = document.getElementById("modeName") as HTMLInputElement;
const modeStatusEl = document.getElementById("modeStatus")!;
document.getElementById("modeBaseButton")!.addEventListener("click", () => sendPluginMessage({ type: "set-mode-base" }));
document.getElementById("modeApplyButton")!.addEventListener("click", () => sendPluginMessage({ type: "apply-mode-values", modeName: modeNameEl.value }));

function showToast(level: ToastLevel, message: string) {
  toastEl.textContent = message;
  toastEl.dataset.level = level;
  toastEl.dataset.visible = "true";

  statusDotEl.dataset.state = level === "error" ? "error" : level === "warning" ? "warning" : "idle";
  statusTextEl.textContent = message;

  if (state.toastTimer !== null) {
    window.clearTimeout(state.toastTimer);
  }

  state.toastTimer = window.setTimeout(() => {
    toastEl.dataset.visible = "false";
    if (!state.busy) {
      statusDotEl.dataset.state = "idle";
      statusTextEl.textContent = t("status_ready", state.locale);
    }
    state.toastTimer = null;
  }, 3200);
}

function applyPrefs(prefs: Partial<UiPrefs>) {
  if (prefs.namingMode === "primitive" || prefs.namingMode === "semantic") namingModeEl.value = prefs.namingMode;
  syncNamingOptions();
  if (typeof prefs.repeatedOnly === "boolean") repeatedOnlyEl.checked = prefs.repeatedOnly;
  if (typeof prefs.autoScanSelection === "boolean") autoScanSelectionEl.checked = prefs.autoScanSelection;
  if (typeof prefs.gridEnabled === "boolean") gridEnabledEl.checked = prefs.gridEnabled;
  if (prefs.gridSnapMode === "grid" || prefs.gridSnapMode === "exact") gridSnapModeSelectEl.value = prefs.gridSnapMode;
  if (typeof prefs.gridBaseUnit === "string") gridBaseUnitSelectEl.value = prefs.gridBaseUnit;
  if (typeof prefs.gridCustomSteps === "string") gridCustomStepsEl.value = prefs.gridCustomSteps;
  if (typeof prefs.colorAliasEnabled === "boolean") colorAliasEnabledEl.checked = prefs.colorAliasEnabled;
  if (typeof prefs.matchExisting === "boolean") matchExistingEl.checked = prefs.matchExisting;
  if (typeof prefs.scaleSnap === "boolean") scaleSnapEl.checked = prefs.scaleSnap;
  if (prefs.primitiveStyle === "scale" || prefs.primitiveStyle === "value") primitiveStyleEl.value = prefs.primitiveStyle;
  if (typeof prefs.colorTolerance === "string" && Array.from(colorToleranceEl.options).some(o => o.value === prefs.colorTolerance)) colorToleranceEl.value = prefs.colorTolerance;
  syncPresetSelect();
  syncSegments();
  // Keep Advanced closed by default, but open it when a saved choice is active so it is never hidden.
  if (matchExistingEl.checked || scaleSnapEl.checked || gridEnabledEl.checked || colorAliasEnabledEl.checked || primitiveStyleEl.value === "scale" || Number(colorToleranceEl.value) > 0) advancedOptionsEl.open = true;
  updateGridConfigVisibility();
  updateGridBaseUnitVisibility();
  updateGridCustomStepsVisibility();
  if (prefs.locale && SUPPORTED_LOCALES.includes(prefs.locale)) {
    setLocale(prefs.locale);
  }
}

function scheduleImpactPreview() {
  clearPreviewRecovery();
  preview.valid = false;
  preview.entryCount = undefined;
  preview.requestId = ++requests.next;
  syncCreateActions();
  if (preview.timer !== undefined) window.clearTimeout(preview.timer);
  if (state.currentStep === 3 && !state.busy) preview.timer = window.setTimeout(requestImpactPreview, 150);
}
function requestImpactPreview() {
  if (preview.timer !== undefined) window.clearTimeout(preview.timer);
  preview.timer = undefined;
  clearPreviewRecovery();
  if (!getSelectedActionTargets().includes("variables") || !state.items.some(item => item.include)) { previewEl.textContent = t(getSelectedActionTargets().includes("variables") ? "preview_no_variables" : "preview_variables_only", state.locale); preview.valid = true; preview.entryCount = 0; syncCreateActions(); return; }
  preview.valid = false; syncCreateActions();
  previewEl.setAttribute("aria-busy", "true");
  previewEl.textContent = t("preview_loading", state.locale);
  preview.requestId = ++requests.next;
  const requestId = preview.requestId;
  preview.recoveryTimer = window.setTimeout(() => {
    if (preview.requestId !== requestId) return;
    preview.recoveryTimer = undefined;
    preview.requestId = ++requests.next;
    preview.valid = false;
    showPreviewRecovery(t("preview_timeout", state.locale));
    syncCreateActions();
  }, 15000);
  sendPluginMessage({ type: "preview-variables", requestId: preview.requestId, collectionName: getCollectionName(), modeName: getModeName(), bindToSelection: false, items: state.items, ...getPlanOptions() });
}

function clearPreviewRecovery() {
  previewEl.setAttribute("aria-busy", "false");
  if (preview.recoveryTimer !== undefined) window.clearTimeout(preview.recoveryTimer);
  preview.recoveryTimer = undefined;
}

function showPreviewRecovery(message: string) {
  previewEl.setAttribute("aria-busy", "false");
  previewEl.replaceChildren();
  const recovery = document.createElement("div"); recovery.className = "preview-recovery";
  const text = document.createElement("p"); text.textContent = message;
  const retry = document.createElement("button"); retry.className = "btn-ghost"; retry.textContent = t("preview_retry", state.locale);
  retry.addEventListener("click", () => { requestImpactPreview(); previewEl.setAttribute("tabindex", "-1"); previewEl.focus(); });
  recovery.append(text, retry);
  previewEl.append(recovery);
}

function requestVariableCreation(bindToSelection: boolean) {
  sendPluginMessage({
    type: "create-variables",
    collectionName: getCollectionName(),
    modeName: getModeName(),
    bindToSelection,
    items: state.items,
    ...getPlanOptions(),
  });
}

function requestTextStyleCreation(applyToSelection: boolean) {
  sendPluginMessage({
    type: "create-text-styles",
    applyToSelection,
    styles: state.textStyles.filter((s) => s.include).map((s) => ({ key: s.key, name: s.name }))
  });
}

function requestColorStyleCreation(applyToSelection: boolean) {
  sendPluginMessage({
    type: "create-color-styles",
    applyToSelection,
    styles: state.colorStyles.filter((s) => s.include).map((s) => ({ key: s.key, name: s.name }))
  });
}

function requestEffectStyleCreation(applyToSelection: boolean) {
  sendPluginMessage({
    type: "create-effect-styles",
    applyToSelection,
    styles: state.effectStyles.filter((s) => s.include).map((s) => ({ key: s.key, name: s.name }))
  });
}

/** One card per created target: a title and one figure per kind of outcome. Kinds the step did not report are left out. */
function renderResultCard(message: { target?: string; created?: number; reused?: number; updated?: number; linked?: number; applied?: number }) {
  const card = document.createElement("section"); card.className = "result-card";
  const title = document.createElement("p"); title.className = "result-title";
  title.textContent = t(message.target ?? "create_variables", state.locale);
  const stats = document.createElement("dl"); stats.className = "result-stats";
  for (const kind of ["created", "reused", "updated", "linked", "applied"] as const) {
    const value = message[kind];
    if (typeof value !== "number") continue;
    const stat = document.createElement("div"); stat.className = "result-stat"; if (value === 0) stat.dataset.zero = "true";
    const label = document.createElement("dt"); label.textContent = t("result_" + kind, state.locale);
    const figure = document.createElement("dd"); figure.textContent = String(value);
    stat.append(figure, label); stats.append(stat);
  }
  card.append(title, stats); resultEl.append(card);
}

function requestSelectedCreation(applyToSelection: boolean) {
  const targets = getNonEmptyCreationTargets();
  if (targets.includes("variables") && !preview.valid) { requestImpactPreview(); return; }
  resultEl.replaceChildren();
  if (targets.length === 0) {
    showToast("warning", t("creation_empty", state.locale));
    return;
  }

  persistPrefs();
  if (applyToSelection) sendPluginMessage({ type: "begin-application" });
  setBusy(true, applyToSelection ? "create-apply" : "create", t("btn_create_loading", state.locale));

  targets.forEach((target) => {
    if (target === "variables") { requestVariableCreation(applyToSelection); return; }
    if (target === "text-styles") { requestTextStyleCreation(applyToSelection); return; }
    if (target === "color-styles") { requestColorStyleCreation(applyToSelection); return; }
    requestEffectStyleCreation(applyToSelection);
  });
}

function syncCreateActions() {
  updateReviewCount();
  const targets = getNonEmptyCreationTargets();
  const hasSelection = targets.length > 0;
  creationEmptyEl.classList.toggle("hidden", hasSelection);
  if (!state.busy) {
    const invalid = targets.includes("variables") && !preview.valid;
    createButtonEl.disabled = !hasSelection || invalid;
    createApplyButtonEl.disabled = !hasSelection || invalid;
  }
}

function getNonEmptyCreationTargets(): ActionTarget[] {
  return getSelectedActionTargets().filter(target => {
    if (target === "variables") return state.items.some(item => item.include) && (!preview.valid || preview.entryCount !== 0);
    const styles = target === "text-styles" ? state.textStyles : target === "color-styles" ? state.colorStyles : state.effectStyles;
    return styles.some(item => item.include);
  });
}

function renderCollectionOptions() {
  const currentCollection = getCollectionName();
  collectionSelectEl.innerHTML = "";

  for (const collection of state.collections) {
    const option = document.createElement("option");
    option.value = collection.name;
    option.textContent = collection.name;
    collectionSelectEl.appendChild(option);
  }

  const newOption = document.createElement("option");
  newOption.value = "__new__";
  newOption.textContent = t("option_new_collection", state.locale);
  collectionSelectEl.appendChild(newOption);

  applyCollectionPref(currentCollection || newCollectionNameEl.value || "Selection Variables");
  renderModeOptions();
}

function renderModeOptions() {
  const currentMode = getModeName();
  const selectedCollection = state.collections.find((entry) => entry.name === collectionSelectEl.value);
  modeSelectEl.innerHTML = "";

  for (const mode of selectedCollection?.modes ?? []) {
    const option = document.createElement("option");
    option.value = mode;
    option.textContent = mode;
    modeSelectEl.appendChild(option);
  }

  const newOption = document.createElement("option");
  newOption.value = "__new__";
  newOption.textContent = t("option_new_mode", state.locale);
  modeSelectEl.appendChild(newOption);

  applyModePref(currentMode || newModeNameEl.value || "Base");
}

function applyCollectionPref(value: string) {
  const existing = state.collections.some((entry) => entry.name === value);
  if (existing) {
    collectionSelectEl.value = value;
  } else {
    collectionSelectEl.value = "__new__";
    newCollectionNameEl.value = value || "Selection Variables";
  }
  updateCollectionVisibility();
}

function applyModePref(value: string) {
  const selectedCollection = state.collections.find((entry) => entry.name === collectionSelectEl.value);
  const existing = selectedCollection?.modes.includes(value);
  if (existing) {
    modeSelectEl.value = value;
  } else {
    modeSelectEl.value = "__new__";
    newModeNameEl.value = value || "Base";
  }
  updateModeVisibility();
}

function updateCollectionVisibility() {
  newCollectionNameEl.classList.toggle("hidden", collectionSelectEl.value !== "__new__");
}

function updateModeVisibility() {
  newModeNameEl.classList.toggle("hidden", modeSelectEl.value !== "__new__");
}

function getCollectionName() {
  return collectionSelectEl.value === "__new__"
    ? newCollectionNameEl.value.trim() || "Selection Variables"
    : collectionSelectEl.value;
}

function getModeName() {
  return modeSelectEl.value === "__new__"
    ? newModeNameEl.value.trim() || "Base"
    : modeSelectEl.value;
}





function updateGridConfigVisibility() {
  gridConfigRowEl.classList.toggle("hidden", !gridEnabledEl.checked);
}

function updateGridBaseUnitVisibility() {
  gridBaseUnitFieldEl.classList.toggle("hidden", gridSnapModeSelectEl.value !== "grid");
}

function updateGridCustomStepsVisibility() {
  gridCustomStepsEl.classList.toggle("hidden", gridBaseUnitSelectEl.value !== "__custom__");
}

/** Preview of what an item will alias to, computed client-side with the same pure
 * functions the backend uses, so the review card never surprises the user. */

function getSelectedActionTargets(): ActionTarget[] {
  return actionTargetEls
    .filter((input) => input.checked)
    .map((input) => input.value)
    .filter((value): value is ActionTarget =>
      value === "variables" || value === "text-styles" || value === "color-styles" || value === "effect-styles"
    );
}

function renderTextStyleDiagnostics() {
  const loc = state.locale;
  const { textNodesFound, styledSegmentsRead, styleCandidatesGenerated } = state.textStyleDiagnostics;
  typographyDiagnosticsEl.innerHTML = `
    <span><strong>${textNodesFound}</strong> ${escapeHtml(t("diag_text_nodes", loc))}</span>
    <span><strong>${styledSegmentsRead}</strong> ${escapeHtml(t("diag_segments", loc))}</span>
    <span><strong>${styleCandidatesGenerated}</strong> ${escapeHtml(t("diag_candidates", loc))}</span>
  `;
}


function sendPluginMessage(message: Record<string, unknown>) {
  if (["scan-selection", "create-variables", "create-text-styles", "create-color-styles", "create-effect-styles", "generate-design-system"].includes(String(message.type))) {
    message.requestId = ++requests.next;
    requests.pending.add(requests.next);
    if (message.type === "scan-selection") {
      requests.activeScan = requests.next;
      if (requests.scanRecoveryTimer !== undefined) window.clearTimeout(requests.scanRecoveryTimer);
      const scanId = requests.activeScan;
      requests.scanRecoveryTimer = window.setTimeout(() => {
        if (requests.activeScan !== scanId) return;
        finishScan(scanId);
        showToast("warning", t("scan_timeout", state.locale));
      }, 15000);
    }
  }
  window.parent.postMessage({ pluginMessage: message }, "*");
}

function syncWindowToggleLabel() {
  windowToggleButtonEl.textContent = state.isMaximized ? t("btn_restore", state.locale) : t("btn_maximize", state.locale);
  windowToggleButtonEl.setAttribute("aria-pressed", String(state.isMaximized));
}







