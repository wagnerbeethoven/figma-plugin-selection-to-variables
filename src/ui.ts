import { reconcileReview, matchesSearch, reviewGroupPath } from "./review";
import { buildVariablePlan } from "./variable-plan";
import { formatPlanError } from "./plan-errors";
import { guideText } from "./guide-i18n";
import { numericPurpose, primitiveName, type NamingMode, type TokenBinding } from "./naming";
let nextRequestId = 0;
const pendingRequests = new Set<number>();
let activeScanRequestId: number | undefined;
let scanRecoveryTimer: number | undefined;

function finishScan(requestId = activeScanRequestId) {
  if (requestId === undefined || requestId !== activeScanRequestId) return;
  pendingRequests.delete(requestId);
  activeScanRequestId = undefined;
  if (scanRecoveryTimer !== undefined) window.clearTimeout(scanRecoveryTimer);
  scanRecoveryTimer = undefined;
  if (!pendingRequests.size) setBusy(false);
}
import { CLEANUP_PRESETS, detectPreset, type CleanupPresetId } from "./presets";
import { auditToCsv, auditToMarkdown, buildAuditReport, consistencyScore, type AuditReport } from "./audit";
import { buildTokenTree, exportFileInfo, formatTokens, type ExportFormat } from "./export-tokens";
import { type Locale, SUPPORTED_LOCALES, LOCALE_LABELS, t } from "./i18n";
import {
  buildGridStepName,
  clusterColors,
  type ColorValue,
  COMMON_FONT_SIZES,
  COMMON_RADII,
  generateGridScale,
  snapToScale,
  type GridConfig,
  type SnapMode,
} from "./shared";

declare const PLUGIN_VERSION: string;
declare const PLUGIN_BUILD_DATE: string;

type UiItem = {
  suggestedName?: string;
  changed?: boolean;
  primitiveName: string;
  bindings: TokenBinding[];
  id: string;
  include: boolean;
  group: "colors" | "texts" | "sizes";
  category: string;
  name: string;
  type: "COLOR" | "STRING" | "FLOAT";
  value: { r: number; g: number; b: number; a: number } | string | number;
  description: string;
  occurrences: number;
  sources: string[];
};

type UiTextStyle = {
  suggestedName?: string;
  key: string;
  name: string;
  occurrences: number;
  include: boolean;
  signature: {
    fontName: { family: string; style: string };
    fontSize: number;
    lineHeight: { unit: string; value?: number };
    letterSpacing: { unit: string; value: number };
    paragraphSpacing: number;
    textCase: string;
    textDecoration: string;
  };
};

type UiColorStyle = {
  suggestedName?: string;
  key: string;
  name: string;
  category: string;
  value: { r: number; g: number; b: number; a: number };
  occurrences: number;
  include: boolean;
};

type UiEffectStyle = {
  suggestedName?: string;
  key: string;
  name: string;
  category: string;
  effects: Array<Record<string, unknown>>;
  occurrences: number;
  include: boolean;
};

type UiPrefs = {
  namingMode?: NamingMode;
  collectionName: string;
  modeName: string;
  repeatedOnly: boolean;
  autoScanSelection: boolean;
  locale: Locale;
  gridEnabled?: boolean;
  gridSnapMode?: SnapMode;
  gridBaseUnit?: string; // raw <select> value: "4" | "8" | "10" | "__custom__"
  gridCustomSteps?: string;
  colorAliasEnabled?: boolean;
  colorTolerance?: string;
  scaleSnap?: boolean;
  matchExisting?: boolean;
};

type UiCollectionOption = {
  name: string;
  modes: string[];
};

type ToastLevel = "info" | "success" | "warning" | "error";
type ActionTarget = "variables" | "text-styles" | "color-styles" | "effect-styles";
type ActiveTab = "colors" | "typography" | "sizes" | "effects";
type UiTextStyleDiagnostics = {
  textNodesFound: number;
  styledSegmentsRead: number;
  styleCandidatesGenerated: number;
};

// ── DOM refs ──────────────────────────────────────────────────────────────────
let previewRequestId = 0;
let previewValid = false;
let previewEntryCount: number | undefined;
let previewTimer: number | undefined;
let previewRecoveryTimer: number | undefined;
const searchEl = document.getElementById("reviewSearch") as HTMLInputElement;
const previewEl = document.getElementById("creationPreview") as HTMLDivElement;
const resultEl = document.getElementById("operationResults") as HTMLDivElement;
const creationEmptyEl = document.getElementById("creationEmpty") as HTMLParagraphElement;
const collapsedGroups = new Set<string>();
const expandedGroups = new Set<string>();
const groupCheckboxItems = new WeakMap<HTMLInputElement, readonly UiItem[]>();
const itemCheckboxDrafts = new WeakMap<HTMLInputElement, UiItem>();
const guideSections = new Set(["colors", "typography", "spacing", "radius", "effects"]);
const guideStatusEl = document.getElementById("guideStatus") as HTMLDivElement;
const guideResultEl = document.getElementById("guideResult") as HTMLDivElement;
const colorsItemsEl = document.getElementById("colorsItems") as HTMLDivElement;
const colorsStylesEl = document.getElementById("colorsStyles") as HTMLDivElement;
const typographyItemsEl = document.getElementById("typographyItems") as HTMLDivElement;
const typographyStylesEl = document.getElementById("typographyStyles") as HTMLDivElement;
const typographyDiagnosticsEl = document.getElementById("typographyDiagnostics") as HTMLDivElement;
const sizesItemsEl = document.getElementById("sizesItems") as HTMLDivElement;
const effectsStylesEl = document.getElementById("effectsStyles") as HTMLDivElement;
const designGuidePanelEl = document.getElementById("designGuidePanel") as HTMLDivElement;
const summaryEl = document.getElementById("summary") as HTMLParagraphElement;
const collectionSelectEl = document.getElementById("collectionSelect") as HTMLSelectElement;
const newCollectionNameEl = document.getElementById("newCollectionName") as HTMLInputElement;
const modeSelectEl = document.getElementById("modeSelect") as HTMLSelectElement;
const newModeNameEl = document.getElementById("newModeName") as HTMLInputElement;
const reviewCountEl = document.getElementById("reviewCount") as HTMLElement;
const selectAllVisibleEl = document.getElementById("selectAllVisible") as HTMLButtonElement;
const selectNoneVisibleEl = document.getElementById("selectNoneVisible") as HTMLButtonElement;
const repeatedOnlyEl = document.getElementById("repeatedOnly") as HTMLInputElement;
const autoScanSelectionEl = document.getElementById("autoScanSelection") as HTMLInputElement;
const gridEnabledEl = document.getElementById("gridEnabled") as HTMLInputElement;
const gridConfigRowEl = document.getElementById("gridConfigRow") as HTMLDivElement;
const gridSnapModeSelectEl = document.getElementById("gridSnapModeSelect") as HTMLSelectElement;
const gridBaseUnitFieldEl = document.getElementById("gridBaseUnitField") as HTMLDivElement;
const gridBaseUnitSelectEl = document.getElementById("gridBaseUnitSelect") as HTMLSelectElement;
const gridCustomStepsEl = document.getElementById("gridCustomSteps") as HTMLInputElement;
const namingModeEl = document.getElementById("namingMode") as HTMLSelectElement;
const namingHelpEl = document.getElementById("namingHelp") as HTMLParagraphElement;
const colorAliasEnabledEl = document.getElementById("colorAliasEnabled") as HTMLInputElement;
const matchExistingEl = document.getElementById("matchExistingEnabled") as HTMLInputElement;
const scaleSnapEl = document.getElementById("scaleSnapEnabled") as HTMLInputElement;
const colorToleranceEl = document.getElementById("colorTolerance") as HTMLSelectElement;
const exportButtonEl = document.getElementById("exportButton") as HTMLButtonElement;
const auditCopyButtonEl = document.getElementById("auditCopyButton") as HTMLButtonElement;
const auditCsvButtonEl = document.getElementById("auditCsvButton") as HTMLButtonElement;
const cleanupPresetEl = document.getElementById("cleanupPreset") as HTMLSelectElement;
const advancedOptionsEl = document.getElementById("advancedOptions") as HTMLDetailsElement;
const exportFormatEl = document.getElementById("exportFormat") as HTMLSelectElement;
const scanButtonEl = document.getElementById("scanButton") as HTMLButtonElement;
const scanPageButtonEl = document.getElementById("scanPageButton") as HTMLButtonElement;
const createButtonEl = document.getElementById("createButton") as HTMLButtonElement;
const createApplyButtonEl = document.getElementById("createApplyButton") as HTMLButtonElement;
const windowToggleButtonEl = document.getElementById("windowToggleButton") as HTMLButtonElement;
const localeSelectEl = document.getElementById("localeSelect") as HTMLSelectElement;
const aboutButtonEl = document.getElementById("aboutButton") as HTMLButtonElement;
const aboutDialogEl = document.getElementById("aboutDialog") as HTMLDialogElement;
const aboutCloseButtonEl = document.getElementById("aboutCloseButton") as HTMLButtonElement;
const aboutVersionEl = document.getElementById("aboutVersion") as HTMLSpanElement;
const aboutBuildDateEl = document.getElementById("aboutBuildDate") as HTMLSpanElement;
const whatsNewSummaryEl = document.getElementById("whatsNewSummary") as HTMLElement;
const whatsNewListEl = document.getElementById("whatsNewList") as HTMLUListElement;
const toastEl = document.getElementById("toast") as HTMLDivElement;
const statusDotEl = document.getElementById("statusDot") as HTMLSpanElement;
const statusTextEl = document.getElementById("statusText") as HTMLSpanElement;
const actionTargetEls = Array.from(document.querySelectorAll('input[name="actionTarget"]')) as HTMLInputElement[];

// Wizard
const backButtonEl = document.getElementById("backButton") as HTMLButtonElement;
const nextButtonEl = document.getElementById("nextButton") as HTMLButtonElement;
const generateButtonEl = document.getElementById("generateButton") as HTMLButtonElement;
const step1IndicatorEl = document.getElementById("step1Indicator") as HTMLDivElement;
const step2IndicatorEl = document.getElementById("step2Indicator") as HTMLDivElement;
const step3IndicatorEl = document.getElementById("step3Indicator") as HTMLDivElement;
const step4IndicatorEl = document.getElementById("step4Indicator") as HTMLDivElement;
const stepPanel1El = document.getElementById("stepPanel1") as HTMLDivElement;
const stepPanel2El = document.getElementById("stepPanel2") as HTMLDivElement;
const stepPanel3El = document.getElementById("stepPanel3") as HTMLDivElement;
const stepPanel4El = document.getElementById("stepPanel4") as HTMLDivElement;
const tabButtonEls = Array.from(document.querySelectorAll(".tab")) as HTMLButtonElement[];
const tabPanelEls = Array.from(document.querySelectorAll(".tab-panel")) as HTMLDivElement[];
const tabColorsEl = document.getElementById("tabColors") as HTMLButtonElement;
const tabTypographyEl = document.getElementById("tabTypography") as HTMLButtonElement;
const tabSizesEl = document.getElementById("tabSizes") as HTMLButtonElement;
const tabEffectsEl = document.getElementById("tabEffects") as HTMLButtonElement;

// ── State ─────────────────────────────────────────────────────────────────────
const state: {
  items: UiItem[];
  colorStyles: UiColorStyle[];
  effectStyles: UiEffectStyle[];
  textStyles: UiTextStyle[];
  textStyleDiagnostics: UiTextStyleDiagnostics;
  selectionCount: number;
  repeatedCount: number;
  collections: UiCollectionOption[];
  selectedNodeTypes: string[];
  acceptedNodeTypes: string[];
  busy: boolean;
  toastTimer: number | null;
  forcedShowAll: boolean;
  isMaximized: boolean;
  currentStep: 1 | 2 | 3 | 4;
  activeTab: ActiveTab;
  locale: Locale;
} = {
  items: [],
  colorStyles: [],
  effectStyles: [],
  textStyles: [],
  textStyleDiagnostics: {
    textNodesFound: 0,
    styledSegmentsRead: 0,
    styleCandidatesGenerated: 0
  },
  selectionCount: 0,
  repeatedCount: 0,
  collections: [],
  selectedNodeTypes: [],
  acceptedNodeTypes: [],
  busy: false,
  toastTimer: null,
  forcedShowAll: false,
  isMaximized: false,
  currentStep: 1,
  activeTab: "colors" as ActiveTab,
  locale: "en"
};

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
  const styles = <T extends { include: boolean }>(list: T[]) => list.filter(style => matchesSearch(style as never, query));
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
  return buildVariablePlan(state.items.filter(i => (i.group === "colors" && guideSections.has("colors")) || (i.group === "sizes" && ["spacing", "radius"].includes(numericPurpose(i.category)) && guideSections.has(numericPurpose(i.category)))), {
    namingMode: namingModeEl.value as NamingMode, gridConfig: getGridConfig(), colorAliasEnabled: getColorAliasEnabled(), colorTolerance: getColorTolerance(), scaleSnap: scaleSnapEl.checked, matchExisting: matchExistingEl.checked
  }, [], []).map(entry => ({ ...entry.item, group: byId.get(entry.item.id)!.group, category: entry.item.category ?? "", name: entry.name, value: entry.value, primitiveName: entry.rootName }));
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
  const list = document.createElement("div");
  let populated = false;
  details.addEventListener("toggle", () => {
  if (!details.open || populated) return;
  populated = true;
  const rows: string[] = [];
  for (const item of items.filter(i => guideSections.has(i.group === "colors" ? "colors" : numericPurpose(i.category)))) {
    rows.push(`${item.name}${item.primitiveName ? " → " + item.primitiveName : ""}: ${typeof item.value === "number" ? item.value + "px" : JSON.stringify(item.value)}`);
  }
  for (const [section, styles] of [["colors", state.colorStyles], ["typography", state.textStyles], ["effects", state.effectStyles]] as const) {
    if (!guideSections.has(section)) continue;
    for (const style of styles.filter(s => s.include)) {
      rows.push(style.name);
    }
  }
  renderPagedList(rows, list, text => { const li = document.createElement("li"); li.textContent = text; return li; }, "ul", 100);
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

/** Value an item will have after the current grid and scale-snap settings are applied. */
function snappedValue(item: UiItem): UiItem["value"] {
  if (item.type !== "FLOAT") return item.value;
  const purpose = numericPurpose(item.category);
  let value: UiItem["value"] = item.value;
  const config = getGridConfig();
  if (purpose === "spacing" && config.enabled) {
    value = config.snapMode === "exact" ? Number(item.value) : snapToScale(Number(item.value), generateGridScale(config.baseUnit, config.customSteps));
  }
  if (scaleSnapEl.checked && (purpose === "radius" || purpose === "typography/font-size")) {
    value = snapToScale(Number(item.value), purpose === "radius" ? COMMON_RADII : COMMON_FONT_SIZES);
  }
  return value;
}

/** Consistency score the selection would have after applying the current options. */
function projectedScore(): number | null {
  const tolerance = getColorTolerance();
  const included = state.items.filter(item => item.include);
  const absorbed = clusterColors(
    included.filter(item => item.type === "COLOR").map(item => ({ id: item.id, value: item.value as ColorValue, weight: item.occurrences ?? 1 })),
    tolerance
  );
  const projected = included.filter(item => !absorbed.has(item.id)).map(item => ({ ...item, value: snappedValue(item) }));
  return consistencyScore(buildAuditReport(projected, 4, state.colorStyles.map(s => ({ name: s.name, value: s.value }))));
}

/** Segmented radios mirror their hidden select, which stays the single source of truth. */
function syncSegments() {
  document.querySelectorAll<HTMLElement>("[data-segment-for]").forEach(group => {
    const select = document.getElementById(group.dataset.segmentFor ?? "") as HTMLSelectElement | null;
    if (!select) return;
    group.querySelectorAll<HTMLInputElement>("input").forEach(radio => { radio.checked = radio.value === select.value; });
  });
}

document.querySelectorAll<HTMLElement>("[data-segment-for]").forEach(group => {
  const select = document.getElementById(group.dataset.segmentFor ?? "") as HTMLSelectElement | null;
  if (!select) return;
  select.addEventListener("change", syncSegments);
  group.querySelectorAll<HTMLInputElement>("input").forEach(radio => radio.addEventListener("change", () => {
    if (!radio.checked || select.value === radio.value) return;
    select.value = radio.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }));
});

function syncPresetSelect() {
  cleanupPresetEl.value = detectPreset({
    colorTolerance: colorToleranceEl.value,
    scaleSnap: scaleSnapEl.checked,
    matchExisting: matchExistingEl.checked,
    gridEnabled: gridEnabledEl.checked,
    gridBaseUnit: gridBaseUnitSelectEl.value,
  });
  syncSegments();
}

cleanupPresetEl.addEventListener("change", () => {
  const id = cleanupPresetEl.value as CleanupPresetId;
  if (id === "custom") return;
  const preset = CLEANUP_PRESETS[id];
  const set = (el: HTMLInputElement | HTMLSelectElement, value: string | boolean) => {
    if (typeof value === "boolean") (el as HTMLInputElement).checked = value; else el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  set(colorToleranceEl, preset.colorTolerance);
  set(scaleSnapEl, preset.scaleSnap);
  set(matchExistingEl, preset.matchExisting);
  set(gridEnabledEl, preset.gridEnabled);
  if (preset.gridEnabled) set(gridBaseUnitSelectEl, preset.gridBaseUnit);
  syncPresetSelect();
});
[colorToleranceEl, scaleSnapEl, matchExistingEl, gridEnabledEl, gridBaseUnitSelectEl].forEach(el => el.addEventListener("change", syncPresetSelect));

function downloadText(filename: string, mime: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function copyText(text: string): boolean {
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  area.remove();
  return ok;
}

let auditSnapshot: { report: AuditReport; score: number | null; markdown: string } | null = null;

auditCopyButtonEl.addEventListener("click", () => {
  if (!auditSnapshot) return;
  const copied = copyText(auditSnapshot.markdown);
  showToast(copied ? "success" : "warning", t(copied ? "toast_audit_copied" : "toast_audit_copy_failed", state.locale));
});

auditCsvButtonEl.addEventListener("click", () => {
  if (!auditSnapshot) return;
  const filename = "consistency-report.csv";
  downloadText(filename, "text/csv", auditToCsv(auditSnapshot.report, auditSnapshot.score));
  showToast("success", t("toast_audit_csv", state.locale, { filename }));
});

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
window.addEventListener("message", (event: MessageEvent) => {
  const message = event.data.pluginMessage;
  if (!message) {
    return;
  }

  if (message.type === "guide-progress") {
    if (!pendingRequests.has(message.requestId)) return;
    guideStatusEl.textContent = message.message; return;
  }
  if (message.type === "guide-summary") {
    if (!pendingRequests.has(message.requestId)) return;
    guideStatusEl.textContent = "";
    const summary = document.createElement("p"); summary.textContent = guideText(message.failed ? "failed" : "result", state.locale, { count: message.count }); guideResultEl.append(summary);
    if (Array.isArray(message.missingFonts) && message.missingFonts.length) {
      const title = document.createElement("p"); title.textContent = guideText("missing", state.locale); guideResultEl.append(title);
      const list = document.createElement("ul");
      for (const font of message.missingFonts) { const li = document.createElement("li"); li.textContent = font; list.append(li); }
      guideResultEl.append(list);
    }
    return;
  }

  if (message.type === "creation-preview") {
    if (message.requestId !== previewRequestId) return;
    clearPreviewRecovery();
    previewValid = !message.error;
    previewEntryCount = message.error ? undefined : message.entries.length;
    previewEl.replaceChildren();
    if (message.error) { showPreviewRecovery(formatPlanError(message.errorDetail ?? message.error, state.locale)); }
    else {
      const entries = message.entries as Array<{name:string;action:string;primitive?:string;linked?:string}>;
      const counts = { create: 0, reuse: 0, update: 0, link: 0 };
      entries.forEach(entry => { counts[entry.action as keyof typeof counts]++; });
      const summary = document.createElement("p");
      summary.textContent = t("preview_counts", state.locale, counts) + (counts.link ? " " + t("preview_linked", state.locale, counts) : ""); previewEl.append(summary);
      const included = state.items.filter(item => item.include);
      const bound = included.reduce((n, item) => n + item.bindings.length, 0);
      const layers = new Set(included.flatMap(item => item.bindings.map(binding => binding.nodeId))).size;
      if (bound > 0) {
        const apply = document.createElement("p");
        apply.textContent = t("preview_apply_impact", state.locale, { bindings: bound, layers });
        previewEl.append(apply);
      }
      const details = document.createElement("details"); details.className = "disclosure";
      const title = document.createElement("summary"); title.textContent = t("preview_details", state.locale); details.append(title);
      const list = document.createElement("div");
      let populated = false;
      details.addEventListener("toggle", () => {
        if (!details.open || populated) return;
        populated = true;
        const cell = (tag: string, text: string) => { const el = document.createElement(tag); el.textContent = text; return el; };
        const head = () => {
          const row = document.createElement("tr");
          row.append(cell("th", t("preview_col_status", state.locale)), cell("th", t("preview_col_variable", state.locale)), cell("th", t("preview_col_target", state.locale)));
          return row;
        };
        renderPagedList(entries, list, entry => {
          const row = document.createElement("tr");
          const status = document.createElement("td"), pill = cell("span", t("preview_" + entry.action, state.locale));
          pill.className = "status-pill"; pill.dataset.action = entry.action; status.append(pill);
          row.append(status, cell("td", entry.name), cell("td", entry.linked ?? entry.primitive ?? ""));
          return row;
        }, "table", 100, head);

      });
      details.append(list); previewEl.append(details);
    }
    syncCreateActions(); return;
  }
  if (message.type === "mode-base-set") { modeStatusEl.textContent = t("mode_base_set", state.locale, message); return; }
  if (message.type === "mode-values-result") {
    modeStatusEl.textContent = message.error ? t(message.error, state.locale) : t("mode_result", state.locale, message);
    return;
  }
  if (message.type === "journal-state") {
    document.getElementById("undoApplyNotice")?.remove();
    if (message.count > 0) {
      const undo = document.createElement("button");
      undo.id = "undoApplyButton"; undo.className = "btn-ghost"; undo.style.width = "auto";
      undo.textContent = t("btn_undo_apply", state.locale, { count: message.count });
      undo.addEventListener("click", () => { undo.disabled = true; sendPluginMessage({ type: "undo-application" }); });
      const notice = document.createElement("div"); notice.className = "undo-notice"; notice.id = "undoApplyNotice";
      const text = document.createElement("span"); text.textContent = t("undo_notice", state.locale, { count: message.count });
      notice.append(text, undo); resultEl.append(notice);
    }
    return;
  }
  if (message.type === "undo-result") {
    const p = document.createElement("p"); p.textContent = t("undo_result", state.locale, message); resultEl.append(p); return;
  }
  if (message.type === "creation-summary") {
    const p = document.createElement("p"); p.textContent = t("result_counts", state.locale, message); resultEl.append(p); return;
  }
  if (message.type === "operation-complete") {
    if (message.requestId === activeScanRequestId) finishScan(message.requestId);
    if (!pendingRequests.has(message.requestId)) return;
    if (Array.isArray(message.failures) && message.failures.length) {
      const details = document.createElement("details"); details.className = "disclosure"; details.open = true;
      const title = document.createElement("summary"); title.textContent = t("application_failures", state.locale, {count:message.failures.length}); details.append(title);
      const list = document.createElement("ul");
      message.failures.forEach((failure: {target:string;field:string;reason:string}) => {const li=document.createElement("li");li.textContent=`${failure.target} · ${failure.field}: ${failure.reason}`;list.append(li);});
      details.append(list); resultEl.append(details);
    }
    pendingRequests.delete(message.requestId);
    if (!pendingRequests.size) { setBusy(false); scheduleImpactPreview(); }
    return;
  }

  if (message.type === "scan-large") {
    finishScan(typeof message.requestId === "number" ? message.requestId : activeScanRequestId);
    summaryEl.replaceChildren();
    const text = document.createElement("span"); text.textContent = t("scan_large_warning", state.locale, { layers: message.layers });
    const proceed = document.createElement("button"); proceed.className = "btn-ghost"; proceed.style.width = "auto"; proceed.textContent = t("scan_large_proceed", state.locale);
    proceed.addEventListener("click", () => requestPageScan(true));
    summaryEl.append(text, document.createTextNode(" "), proceed);
    return;
  }

  if (message.type === "scan-result") {
    // A scan response is itself proof that the read-only operation has ended.
    // The fallback also supports a running backend from an older plugin build.
    finishScan(typeof message.requestId === "number" ? message.requestId : activeScanRequestId);
    const hasRepeatedItems = message.repeatedCount > 0;
    state.forcedShowAll = !hasRepeatedItems;
    const reviewKey = (item: UiItem) => item.bindings?.map(binding => [binding.nodeId, binding.field, binding.paintIndex ?? ""].join(":")).sort().join("|") || item.id;
    state.items = reconcileReview(message.items as UiItem[], state.items, reviewKey);
    state.colorStyles = reconcileReview(Array.isArray(message.colorStyles) ? message.colorStyles : [], state.colorStyles, (item: UiColorStyle) => item.key);
    state.effectStyles = reconcileReview(Array.isArray(message.effectStyles) ? message.effectStyles : [], state.effectStyles, (item: UiEffectStyle) => item.key);
    state.textStyles = reconcileReview(Array.isArray(message.textStyles) ? message.textStyles : [], state.textStyles, (item: UiTextStyle) => item.key);
    const changedCount = state.items.filter(item => item.changed).length;
    if (changedCount) showToast("warning", t("review_changed", state.locale, {count:changedCount}));
    scheduleImpactPreview();
    state.textStyleDiagnostics = message.textStyleDiagnostics ?? state.textStyleDiagnostics;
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
  }

  if (message.type === "text-styles-result") {
    state.textStyles = Array.isArray(message.textStyles)
      ? message.textStyles.map((s: UiTextStyle) => ({ ...s, include: s.include ?? true }))
      : [];
    state.textStyleDiagnostics = message.textStyleDiagnostics ?? state.textStyleDiagnostics;
    render();
    return;
  }

  if (message.type === "color-styles-result") {
    state.colorStyles = Array.isArray(message.colorStyles)
      ? message.colorStyles.map((s: UiColorStyle) => ({ ...s, include: s.include ?? true }))
      : [];
    render();
    return;
  }

  if (message.type === "effect-styles-result") {
    state.effectStyles = Array.isArray(message.effectStyles)
      ? message.effectStyles.map((s: UiEffectStyle) => ({ ...s, include: s.include ?? true }))
      : [];
    render();
    return;
  }

  if (message.type === "prefs-loaded") {
    applyPrefs(message.prefs as Partial<UiPrefs>);
    return;
  }

  if (message.type === "collections-loaded") {
    state.collections = Array.isArray(message.collections) ? message.collections : [];
    renderCollectionOptions();
    return;
  }

  if (message.type === "backend-ready") {
    showToast("info", t("toast_plugin_ready", state.locale));
    return;
  }

  if (message.type === "selection-updated") {
    if (message.selectionCount === 0 && state.items.length === 0) {
      statusTextEl.textContent = t("status_nothing_selected", state.locale);
    }
    return;
  }

  if (message.type === "action-feedback") {
    if (message.level === "error" && state.currentStep === 4) { const p = document.createElement("p"); p.textContent = message.message; guideResultEl.append(p); }
    if (message.level === "error") { const p=document.createElement("p");p.textContent=message.message;resultEl.append(p); }
    if (state.busy) statusTextEl.textContent = message.message as string;
    showToast(message.level as ToastLevel, message.message as string);
    if (message.level === "error") {
      statusTextEl.textContent = t("status_something_wrong", state.locale);
    }
  }
});

let searchRenderTimer: number | undefined;
searchEl.addEventListener("input", () => {
  if (searchRenderTimer !== undefined) window.clearTimeout(searchRenderTimer);
  searchRenderTimer = window.setTimeout(() => { searchRenderTimer = undefined; render(); }, 180);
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
colorToleranceEl.addEventListener("change", () => {
  persistPrefs();
  render();
  scheduleImpactPreview();
});

actionTargetEls.forEach((input) => {
  input.addEventListener("change", () => { syncCreateActions(); scheduleImpactPreview(); });
});

// ── About dialog ──────────────────────────────────────────────────────────────
aboutVersionEl.textContent = PLUGIN_VERSION;

function formatBuildDate(isoDate: string, locale: Locale): string {
  try {
    const date = new Date(isoDate + "T12:00:00");
    const intlLocale = locale === "pt-BR" ? "pt-BR" : locale === "es" ? "es-ES" : "en-US";
    return date.toLocaleDateString(intlLocale, { day: "numeric", month: "long", year: "numeric" });
  } catch {
    return isoDate;
  }
}

function syncAboutDate(locale: Locale) {
  aboutBuildDateEl.textContent = formatBuildDate(PLUGIN_BUILD_DATE, locale);
}

syncAboutDate(state.locale);

function renderWhatsNew(locale: Locale) {
  whatsNewSummaryEl.textContent = t("whats_new_title", locale, { version: PLUGIN_VERSION });
  const items = [
    "release_cleanup",
    "release_report",
    "release_undo_mode",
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

function renderHowToUse(locale: Locale) {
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
    sendPluginMessage({ type: "open-url", url: btn.dataset.url! });
  });
});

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
function renderAuditReport() {
  const body = document.getElementById("auditBody")!;
  const auditSummaryEl = document.getElementById("auditSummary")!;
  auditSummaryEl.textContent = t("audit_title", state.locale);
  body.replaceChildren();
  auditSnapshot = null;
  auditCopyButtonEl.disabled = auditCsvButtonEl.disabled = true;
  if (!hasResults()) return;
  const loc = state.locale;
  const report = buildAuditReport(state.items, 4, state.colorStyles.map(s => ({ name: s.name, value: s.value })));
  const score = consistencyScore(report);
  const projected = projectedScore();
  const list = (values: number[]) => values.slice(0, 8).join(", ") + (values.length > 8 ? "…" : "");
  const noEmptyList = (text: string) => text.replace(/\s*\(\)/, "");
  const scoreLine = score === null ? [] : [t("audit_score", loc, { score })];
  const lines = [
    ...scoreLine,
    ...(score !== null && projected !== null && projected !== score ? [t("audit_score_projected", loc, { score: projected })] : []),
    ...(report.colors.unique > 0 ? [t("audit_colors", loc, report.colors)] : []),
    ...(report.fontSizes.unique > 0 ? [noEmptyList(t("audit_font_sizes", loc, { unique: report.fontSizes.unique, off: report.fontSizes.offScale.length, list: list(report.fontSizes.offScale) }))] : []),
    ...(report.spacing.unique > 0 ? [noEmptyList(t("audit_spacing", loc, { unique: report.spacing.unique, off: report.spacing.offGrid.length, list: list(report.spacing.offGrid) }))] : []),
    ...(report.radii.unique > 0 ? [t("audit_radii", loc, report.radii)] : []),
    ...(report.colorStyles.nearDuplicates ? [t("audit_color_styles", loc, report.colorStyles)] : []),
  ];
  lines.forEach((text, index) => {
    const p = document.createElement("p");
    p.className = index === 0 && score !== null ? "summary-text audit-score" : "summary-text";
    p.textContent = text; body.append(p);
  });
  auditSummaryEl.textContent = score === null ? t("audit_title", loc) : `${t("audit_title", loc)} · ${score}/100`;
  auditSnapshot = { report, score, markdown: auditToMarkdown(t("audit_title", loc), lines) };
  auditCopyButtonEl.disabled = auditCsvButtonEl.disabled = false;
}

function render() {
  renderAuditReport();
  if (searchRenderTimer !== undefined) window.clearTimeout(searchRenderTimer);
  searchRenderTimer = undefined;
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
    renderGroupInto("colors", grouped.colors, colorsItemsEl);
  } else {
    colorsItemsEl.innerHTML = `<p class="empty">${t("empty_colors", loc)}</p>`;
  }
  colorsStylesEl.innerHTML = "";
  if (state.activeTab === "colors") renderPagedList(state.colorStyles.filter(item => matchesSearch(item, searchEl.value)), colorsStylesEl, buildColorStyleCard);

  // ── Typography tab ──
  typographyItemsEl.innerHTML = "";
  if (state.activeTab === "typography" && grouped.texts.length > 0) {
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

function renderPagedList<T>(items: T[], container: HTMLElement, build: (item: T) => HTMLElement, tag = "div", pageSize = 50, header?: () => HTMLElement) {
  let page = 0;
  const draw = (focusDirection?: string) => {
    container.replaceChildren();
    const list = document.createElement(tag); list.className = tag === "table" ? "preview-table" : "paged-items";
    if (header) list.append(header());
    const start = page * pageSize;
    for (const item of items.slice(start, start + pageSize)) list.append(build(item));
    container.append(list);
    if (items.length <= pageSize) return;
    const nav = document.createElement("nav"); nav.className = "list-pagination"; nav.setAttribute("aria-label", t("list_pages", state.locale));
    const status = document.createElement("span"); status.setAttribute("role", "status"); status.setAttribute("tabindex", "-1"); status.textContent = t("list_range", state.locale, { start: start + 1, end: Math.min(start + pageSize, items.length), total: items.length });
    const previous = document.createElement("button"), next = document.createElement("button");
    previous.className = next.className = "btn-ghost";
    previous.textContent = t("list_previous", state.locale); next.textContent = t("list_next", state.locale);
    previous.disabled = page === 0; next.disabled = start + pageSize >= items.length;
    previous.addEventListener("click", () => { if (page > 0) { page--; draw("previous"); } });
    next.addEventListener("click", () => { if (start + pageSize < items.length) { page++; draw("next"); } });
    nav.append(previous, status, next); container.append(nav);
    if (focusDirection) { const button = focusDirection === "next" ? next : previous; (button.disabled ? status : button).focus(); }
  };
  draw();
}

// ── Group render ──────────────────────────────────────────────────────────────
function renderGroupInto(groupKey: "colors" | "texts" | "sizes", items: UiItem[], container: HTMLDivElement) {
  const groups = new Map<string, UiItem[]>();
  for (const item of items) { const path = reviewGroupPath(item.name); if (!groups.has(path)) groups.set(path, []); groups.get(path)!.push(item); }
  for (const [path, children] of [...groups].sort(([a],[b])=>a.localeCompare(b))) renderPathGroup(groupKey, children, container, path);
}

function renderPathGroup(groupKey: "colors" | "texts" | "sizes", items: UiItem[], container: HTMLDivElement, path: string) {
  if (items.length === 0) return;

  const title = path;
  const nested = path !== reviewGroupPath(items[0].name);
  if (nested && !expandedGroups.has(path)) collapsedGroups.add(path);
  const bodyId = `group-body-${groupKey}-${encodeURIComponent(path)}`;

  const section = document.createElement("div");
  section.className = "group-section";

  const header = document.createElement("div");
  header.className = "group-header";
  header.setAttribute("role", "button");
  header.setAttribute("tabindex", "0");
  header.setAttribute("aria-expanded", String(!collapsedGroups.has(path)));
  header.setAttribute("aria-controls", bodyId);
  header.innerHTML = `<span>${escapeHtml(title)}</span><span style="font-weight:400;font-size:12px;font-variant-numeric:tabular-nums;" aria-hidden="true">${items.length}</span>`;

  const body = document.createElement("div");
  body.className = "group-body";
  body.id = bodyId;
  body.classList.toggle("collapsed", collapsedGroups.has(path));

  const toggle = () => {
    const collapsed = body.classList.toggle("collapsed");
    header.setAttribute("aria-expanded", String(!collapsed));
    if (collapsed) { collapsedGroups.add(path); expandedGroups.delete(path); }
    else { collapsedGroups.delete(path); expandedGroups.add(path); populate(); }
  };
  header.addEventListener("click", toggle);
  header.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
  });

  const select = document.createElement("input"); select.type = "checkbox";
  groupCheckboxItems.set(select, items);
  select.checked = items.every(item => item.include); select.indeterminate = !select.checked && items.some(item => item.include);
  select.setAttribute("aria-label", t("select_group", state.locale) + ": " + path);
  select.addEventListener("change", () => { items.forEach(item => item.include = select.checked); syncReviewCheckboxes(); scheduleImpactPreview(); });
  const selectLabel = document.createElement("label"); selectLabel.className = "toggle"; selectLabel.append(select, document.createTextNode(t("select_group", state.locale))); body.append(selectLabel);
  let populated = false;
  const populate = () => {
  if (populated) return;
  populated = true;
  const depth = path.split("/").length;
  const children = new Map<string, UiItem[]>();
  const leaves: UiItem[] = [];
  for (const item of items) {
    const parts = item.name.split("/");
    if (parts.length <= depth + 1) leaves.push(item);
    else { const nextPath = parts.slice(0, depth + 1).join("/"); if (!children.has(nextPath)) children.set(nextPath, []); children.get(nextPath)!.push(item); }
  }
  if (leaves.length) {
    const cards = document.createElement("div");
    renderPagedList(leaves, cards, buildItemCard);
    body.append(cards);
  }
  for (const [nextPath, childItems] of [...children].sort(([a], [b]) => a.localeCompare(b))) renderPathGroup(groupKey, childItems, body, nextPath);
  };
  if (!collapsedGroups.has(path)) populate();

  section.appendChild(header);
  section.appendChild(body);
  container.appendChild(section);
}

selectAllVisibleEl.addEventListener("click", () => setScopeIncluded(true));
selectNoneVisibleEl.addEventListener("click", () => setScopeIncluded(false));

function syncReviewCheckboxes() {
  updateReviewCount();
  document.querySelectorAll<HTMLInputElement>("input").forEach(input => {
    const group = groupCheckboxItems.get(input);
    if (group) {
      input.checked = group.every(item => item.include);
      input.indeterminate = !input.checked && group.some(item => item.include);
    }
    const item = itemCheckboxDrafts.get(input);
    if (item) input.checked = item.include;
  });
}

// ── Card builders ─────────────────────────────────────────────────────────────
function buildItemCard(item: UiItem) {
  const wrapper = document.createElement("article");
  wrapper.className = "item";
  const valueLabel = getValueLabel(item);
  const sourceSummary = getSourceSummary(item.sources);
  wrapper.title = [item.description, ...item.sources].filter(Boolean).join("\n");

  const colorPreview =
    item.type === "COLOR"
      ? (() => {
          const c = item.value as { r: number; g: number; b: number; a: number };
          return `<div class="color-chip" aria-hidden="true" style="background:rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${c.a})"></div>`;
        })()
      : "";

  const badgeClass = `badge-${item.group}`;
  const loc = state.locale;
  const groupLabel = escapeHtml(t(`group_${item.group}`, loc));
  const aliasTarget = computeAliasPreview(item);
  const aliasBadge = aliasTarget
    ? `<span class="badge badge-alias">${escapeHtml(t("badge_will_alias", loc))} ${escapeHtml(aliasTarget)}</span>`
    : "";

  const nameInput = document.createElement("input");
  nameInput.className = "item-name-input";
  nameInput.value = item.name;
  nameInput.setAttribute("aria-label", t("aria_name_token", loc));

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = item.include;
  checkbox.setAttribute("aria-label", `${t("checkbox_include", loc)}: ${item.name}`);
  itemCheckboxDrafts.set(checkbox, item);
  checkbox.style.cssText = "width:14px;height:14px;padding:0;cursor:pointer;";

  nameInput.addEventListener("input", (e: Event) => {
    item.name = (e.target as HTMLInputElement).value;
    scheduleImpactPreview();
    checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  });

  checkbox.addEventListener("change", (e: Event) => {
    item.include = (e.target as HTMLInputElement).checked;
    syncReviewCheckboxes();
    scheduleImpactPreview();
  });

  wrapper.innerHTML = `
    <div class="item-line">
      ${colorPreview}
      <div class="item-main">
        <div class="item-value">${escapeHtml(valueLabel)}</div>
        <div class="item-occurrences" aria-hidden="true">${item.occurrences}×</div>
      </div>
    </div>
    <div class="item-meta">
      <span class="badge ${badgeClass}">${groupLabel}</span>
      ${item.changed ? `<span class="badge">${escapeHtml(t("value_changed", loc))}</span>` : ""}
      <span class="badge">${escapeHtml(item.category)}</span>
      ${aliasBadge}
      <span style="font-size:12px;color:var(--figma-color-text-secondary);">${escapeHtml(sourceSummary)}</span>
    </div>
  `;

  const mainEl = wrapper.querySelector(".item-main") as HTMLDivElement;
  mainEl.insertBefore(nameInput, mainEl.firstChild);
  mainEl.appendChild(checkbox);

  return wrapper;
}

function buildTextStyleCard(item: UiTextStyle) {
  const wrapper = document.createElement("article");
  wrapper.className = "item";
  const family = item.signature?.fontName?.family ?? "Unknown";
  const style = item.signature?.fontName?.style ?? "Unknown";
  wrapper.title = `${family} ${style}`;

  wrapper.innerHTML = `
    <div class="item-line">
      <div class="item-main style-main">
        <input class="item-name-input" aria-label="${escapeHtml(t("aria_name_text_style", state.locale))}" value="${escapeHtml(item.name)}" />
        <div class="item-value">${escapeHtml(formatTextStyleValue(item))}</div>
        <div class="item-occurrences">${item.occurrences}×</div>
      </div>
    </div>
    <div class="item-meta">
      <span class="badge badge-style">${escapeHtml(t("badge_text_style", state.locale).toUpperCase())}</span>
      <span class="badge">${escapeHtml(family)}</span>
      <span style="font-size:12px;color:var(--figma-color-text-secondary);">${escapeHtml(style)}</span>
    </div>
  `;

  const input = wrapper.querySelector(".item-name-input") as HTMLInputElement;
  input.addEventListener("input", (e: Event) => {
    item.name = (e.target as HTMLInputElement).value;
    checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  });

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = item.include;
  checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  checkbox.style.cssText = "width:14px;height:14px;padding:0;cursor:pointer;";
  checkbox.addEventListener("change", (e: Event) => {
    item.include = (e.target as HTMLInputElement).checked;
    syncCreateActions();
  });
  const mainEl = wrapper.querySelector(".item-main") as HTMLDivElement;
  mainEl.appendChild(checkbox);

  return wrapper;
}

function buildColorStyleCard(item: UiColorStyle) {
  const wrapper = document.createElement("article");
  wrapper.className = "item";
  wrapper.title = rgbaLabel(item.value);

  wrapper.innerHTML = `
    <div class="item-line">
      <div class="color-chip" style="background:rgba(${Math.round(item.value.r * 255)},${Math.round(item.value.g * 255)},${Math.round(item.value.b * 255)},${item.value.a})" aria-hidden="true"></div>
      <div class="item-main style-main">
        <input class="item-name-input" aria-label="${escapeHtml(t("aria_name_color_style", state.locale))}" value="${escapeHtml(item.name)}" />
        <div class="item-value">${escapeHtml(rgbaLabel(item.value))}</div>
        <div class="item-occurrences">${item.occurrences}×</div>
      </div>
    </div>
    <div class="item-meta">
      <span class="badge badge-style">${escapeHtml(t("badge_color_style", state.locale).toUpperCase())}</span>
      <span class="badge">${escapeHtml(item.category)}</span>
    </div>
  `;

  const input = wrapper.querySelector(".item-name-input") as HTMLInputElement;
  input.addEventListener("input", (e: Event) => {
    item.name = (e.target as HTMLInputElement).value;
    checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  });

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = item.include;
  checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  checkbox.style.cssText = "width:14px;height:14px;padding:0;cursor:pointer;";
  checkbox.addEventListener("change", (e: Event) => {
    item.include = (e.target as HTMLInputElement).checked;
    syncCreateActions();
  });
  const mainEl = wrapper.querySelector(".item-main") as HTMLDivElement;
  mainEl.appendChild(checkbox);

  return wrapper;
}

function buildEffectStyleCard(item: UiEffectStyle) {
  const wrapper = document.createElement("article");
  wrapper.className = "item";
  wrapper.title = summarizeEffects(item.effects);

  wrapper.innerHTML = `
    <div class="item-line">
      <div class="item-main style-main">
        <input class="item-name-input" aria-label="${escapeHtml(t("aria_name_effect_style", state.locale))}" value="${escapeHtml(item.name)}" />
        <div class="item-value">${escapeHtml(summarizeEffects(item.effects))}</div>
        <div class="item-occurrences">${item.occurrences}×</div>
      </div>
    </div>
    <div class="item-meta">
      <span class="badge badge-style">${escapeHtml(t("badge_effect_style", state.locale).toUpperCase())}</span>
      <span class="badge">${escapeHtml(item.category)}</span>
    </div>
  `;

  const input = wrapper.querySelector(".item-name-input") as HTMLInputElement;
  input.addEventListener("input", (e: Event) => {
    item.name = (e.target as HTMLInputElement).value;
    checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  });

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = item.include;
  checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  checkbox.style.cssText = "width:14px;height:14px;padding:0;cursor:pointer;";
  checkbox.addEventListener("change", (e: Event) => {
    item.include = (e.target as HTMLInputElement).checked;
    syncCreateActions();
  });
  const mainEl = wrapper.querySelector(".item-main") as HTMLDivElement;
  mainEl.appendChild(checkbox);

  return wrapper;
}

// ── Utility ───────────────────────────────────────────────────────────────────
function groupItemsByType(items: UiItem[]) {
  return items.reduce(
    (acc, item) => {
      acc[item.group].push(item);
      return acc;
    },
    { colors: [] as UiItem[], texts: [] as UiItem[], sizes: [] as UiItem[] }
  );
}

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
      matchExisting: matchExistingEl.checked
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
  if (typeof prefs.colorTolerance === "string" && Array.from(colorToleranceEl.options).some(o => o.value === prefs.colorTolerance)) colorToleranceEl.value = prefs.colorTolerance;
  syncPresetSelect();
  syncSegments();
  // Keep Advanced closed by default, but open it when a saved choice is active so it is never hidden.
  if (matchExistingEl.checked || scaleSnapEl.checked || gridEnabledEl.checked || colorAliasEnabledEl.checked || Number(colorToleranceEl.value) > 0) advancedOptionsEl.open = true;
  updateGridConfigVisibility();
  updateGridBaseUnitVisibility();
  updateGridCustomStepsVisibility();
  if (prefs.locale && SUPPORTED_LOCALES.includes(prefs.locale)) {
    setLocale(prefs.locale);
  }
}

function scheduleImpactPreview() {
  clearPreviewRecovery();
  previewValid = false;
  previewEntryCount = undefined;
  previewRequestId = ++nextRequestId;
  syncCreateActions();
  if (previewTimer !== undefined) window.clearTimeout(previewTimer);
  if (state.currentStep === 3 && !state.busy) previewTimer = window.setTimeout(requestImpactPreview, 150);
}
function requestImpactPreview() {
  if (previewTimer !== undefined) window.clearTimeout(previewTimer);
  previewTimer = undefined;
  clearPreviewRecovery();
  if (!getSelectedActionTargets().includes("variables") || !state.items.some(item => item.include)) { previewEl.textContent = t(getSelectedActionTargets().includes("variables") ? "preview_no_variables" : "preview_variables_only", state.locale); previewValid = true; previewEntryCount = 0; syncCreateActions(); return; }
  previewValid = false; syncCreateActions();
  previewEl.setAttribute("aria-busy", "true");
  previewEl.textContent = t("preview_loading", state.locale);
  previewRequestId = ++nextRequestId;
  const requestId = previewRequestId;
  previewRecoveryTimer = window.setTimeout(() => {
    if (previewRequestId !== requestId) return;
    previewRecoveryTimer = undefined;
    previewRequestId = ++nextRequestId;
    previewValid = false;
    showPreviewRecovery(t("preview_timeout", state.locale));
    syncCreateActions();
  }, 15000);
  sendPluginMessage({ type: "preview-variables", requestId: previewRequestId, collectionName: getCollectionName(), modeName: getModeName(), bindToSelection: false, items: state.items, namingMode: namingModeEl.value, gridConfig: getGridConfig(), colorAliasEnabled: getColorAliasEnabled(), colorTolerance: getColorTolerance(), scaleSnap: scaleSnapEl.checked, matchExisting: matchExistingEl.checked });
}

function clearPreviewRecovery() {
  previewEl.setAttribute("aria-busy", "false");
  if (previewRecoveryTimer !== undefined) window.clearTimeout(previewRecoveryTimer);
  previewRecoveryTimer = undefined;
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
    gridConfig: getGridConfig(),
    namingMode: namingModeEl.value as NamingMode,
    colorAliasEnabled: getColorAliasEnabled(), colorTolerance: getColorTolerance(), scaleSnap: scaleSnapEl.checked, matchExisting: matchExistingEl.checked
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

function requestSelectedCreation(applyToSelection: boolean) {
  const targets = getNonEmptyCreationTargets();
  if (targets.includes("variables") && !previewValid) { requestImpactPreview(); return; }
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
    const invalid = targets.includes("variables") && !previewValid;
    createButtonEl.disabled = !hasSelection || invalid;
    createApplyButtonEl.disabled = !hasSelection || invalid;
  }
}

function getNonEmptyCreationTargets(): ActionTarget[] {
  return getSelectedActionTargets().filter(target => {
    if (target === "variables") return state.items.some(item => item.include) && (!previewValid || previewEntryCount !== 0);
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

function parseCustomSteps(input: string): number[] {
  return input
    .split(/[,\s]+/)
    .map((part) => Number(part))
    .filter((n) => Number.isFinite(n) && n > 0);
}

function getGridConfig(): GridConfig {
  const snapMode = (gridSnapModeSelectEl.value === "exact" ? "exact" : "grid") as SnapMode;
  const isCustomBase = gridBaseUnitSelectEl.value === "__custom__";
  const customSteps = isCustomBase ? parseCustomSteps(gridCustomStepsEl.value) : undefined;
  const baseUnit = isCustomBase ? 8 : Number(gridBaseUnitSelectEl.value) || 8;
  return {
    enabled: gridEnabledEl.checked,
    snapMode,
    baseUnit,
    customSteps: customSteps && customSteps.length > 0 ? customSteps : undefined,
  };
}

function getColorTolerance(): number {
  return Number(colorToleranceEl.value) || 0;
}

function getColorAliasEnabled(): boolean {
  return colorAliasEnabledEl.checked;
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
function computeAliasPreview(item: UiItem): string | null {
  if (item.type === "FLOAT" && numericPurpose(item.category) === "spacing" && getGridConfig().enabled) {
    const config = getGridConfig();
    const step = config.snapMode === "exact" ? Number(item.value) : snapToScale(Number(item.value), generateGridScale(config.baseUnit, config.customSteps));
    return buildGridStepName(step);
  }
  if (item.type === "FLOAT" && scaleSnapEl.checked) {
    const purpose = numericPurpose(item.category);
    if (purpose === "radius" || purpose === "typography/font-size") {
      return primitiveName("FLOAT", item.category, snapToScale(Number(item.value), purpose === "radius" ? COMMON_RADII : COMMON_FONT_SIZES));
    }
  }
  if (namingModeEl.value === "semantic" || (item.type === "COLOR" && getColorAliasEnabled())) return item.primitiveName;
  return null;
}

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

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sendPluginMessage(message: Record<string, unknown>) {
  if (["scan-selection", "create-variables", "create-text-styles", "create-color-styles", "create-effect-styles", "generate-design-system"].includes(String(message.type))) {
    message.requestId = ++nextRequestId;
    pendingRequests.add(nextRequestId);
    if (message.type === "scan-selection") {
      activeScanRequestId = nextRequestId;
      if (scanRecoveryTimer !== undefined) window.clearTimeout(scanRecoveryTimer);
      const scanId = activeScanRequestId;
      scanRecoveryTimer = window.setTimeout(() => {
        if (activeScanRequestId !== scanId) return;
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

function getValueLabel(item: UiItem) {
  if (item.type === "COLOR") {
    const c = item.value as { r: number; g: number; b: number; a: number };
    return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${roundAlpha(c.a)})`;
  }
  return String(item.value);
}

function getSourceSummary(sources: string[]) {
  if (sources.length === 0) return t("source_none", state.locale);
  if (sources.length === 1) return sources[0];
  return `${sources[0]} ${t("source_more", state.locale, { count: sources.length - 1 })}`;
}

function formatTextStyleValue(item: UiTextStyle) {
  const lineHeightUnit = item.signature?.lineHeight?.unit ?? "AUTO";
  const lineHeightValue = item.signature?.lineHeight?.value ?? 0;
  const fontSize = item.signature?.fontSize ?? 0;
  const lineHeight = lineHeightUnit === "AUTO" ? "auto" : `${lineHeightValue}${lineHeightUnit === "PIXELS" ? "px" : "%"}`;
  return `${fontSize}px / ${lineHeight}`;
}

function rgbaLabel(value: { r: number; g: number; b: number; a: number }) {
  return `rgba(${Math.round(value.r * 255)}, ${Math.round(value.g * 255)}, ${Math.round(value.b * 255)}, ${roundAlpha(value.a)})`;
}

function summarizeEffects(effects: Array<Record<string, unknown>>) {
  return effects
    .map((effect) => {
      const type = String(effect.type ?? "EFFECT").toLowerCase().replace(/_/g, " ");
      const radius = typeof effect.radius === "number" ? `${effect.radius}px` : "";
      return [type, radius].filter(Boolean).join(" ");
    })
    .join(" | ");
}

function roundAlpha(value: number) {
  return Number(value.toFixed(3));
}

