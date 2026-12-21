import { t } from "../shared/i18n";
import { matchesSearch } from "./review";
import { requestImpactPreview, scheduleImpactPreview } from "./ui-actions";
import { syncReviewCheckboxes } from "./ui-cards";
import { backButtonEl, createApplyButtonEl, createButtonEl, generateButtonEl, nextButtonEl, repeatedOnlyEl, reviewCountEl, searchEl, selectAllVisibleEl, selectNoneVisibleEl, state, step1IndicatorEl, step2IndicatorEl, step3IndicatorEl, step4IndicatorEl, stepPanel1El, stepPanel2El, stepPanel3El, stepPanel4El, tabButtonEls, tabColorsEl, tabEffectsEl, tabPanelEls, tabSizesEl, tabTypographyEl, type ActiveTab } from "./ui-context";
import { render, renderDesignGuide } from "./ui-render";

// ── Wizard navigation ─────────────────────────────────────────────────────────
export function stepTo(n: 1 | 2 | 3 | 4) {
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

export function hasResults(): boolean {
  return (
    state.items.length > 0 ||
    state.textStyles.length > 0 ||
    state.colorStyles.length > 0 ||
    state.effectStyles.length > 0
  );
}

export function syncStepUI() {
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
export function reviewScope(): Array<{ include: boolean }> {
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

export function updateTargetCounts() {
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

export function updateReviewCount() {
  updateTargetCounts();
  const scope = reviewScope();
  reviewCountEl.textContent = scope.length === 0 ? "" : t("review_included", state.locale, { included: scope.filter(i => i.include).length, total: scope.length });
  selectAllVisibleEl.disabled = selectNoneVisibleEl.disabled = scope.length === 0;
}

export function setScopeIncluded(include: boolean) {
  reviewScope().forEach(entry => { entry.include = include; });
  syncReviewCheckboxes();
  scheduleImpactPreview();
}

export function updateTabCounts() {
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

export function setActiveTab(tab: ActiveTab) {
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
