import { t } from "../shared/i18n";
import { numericPurpose } from "../shared/naming";
import { formatPlanError } from "../shared/plan-errors";
import { clusterColors, type ColorValue } from "../shared/shared";
import { buildVariablePlan } from "../shared/variable-plan";
import { buildAuditReport, consistencyScore } from "./audit";
import { matchesSearch } from "./review";
import { renderAuditReport } from "./ui-audit";
import { buildColorStyleCard, buildEffectStyleCard, buildTextStyleCard, groupItemsByType, renderGroupInto, renderPagedList } from "./ui-cards";
import { colorsItemsEl, colorsStylesEl, designGuidePanelEl, effectsStylesEl, generateButtonEl, guideSections, namingModeEl, repeatedOnlyEl, review, scaleSnapEl, searchEl, sizesItemsEl, state, summaryEl, typographyDiagnosticsEl, typographyItemsEl, typographyStylesEl } from "./ui-context";
import { escapeHtml, rgbaToHex } from "./ui-format";
import { getColorTolerance, getGridConfig, getPlanOptions, snappedValue } from "./ui-options";
import { renderPagedTable, type TableCell } from "./ui-preview";
import { renderRoleSuggestions } from "./ui-roles";
import { hasResults, syncStepUI, updateReviewCount, updateTabCounts } from "./ui-wizard";

export function getGuideItems() {
  const byId = new Map(state.items.map(item => [item.id, item]));
  return buildVariablePlan(state.items.filter(i => (i.group === "colors" && guideSections.has("colors")) || (i.group === "sizes" && ["spacing", "radius"].includes(numericPurpose(i.category)) && guideSections.has(numericPurpose(i.category)))), getPlanOptions(), [], []).map(entry => ({ ...entry.item, group: byId.get(entry.item.id)!.group, category: entry.item.category ?? "", name: entry.name, value: entry.value, primitiveName: entry.rootName }));
}

/** A color shows a swatch and its hex; a number shows px; anything else is printed as is. */
export function guideValueCell(value: unknown): TableCell {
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

export function renderDesignGuide() {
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

/** Consistency score the selection would have after applying the current options. */
export function projectedScore(): number | null {
  const tolerance = getColorTolerance();
  const included = state.items.filter(item => item.include);
  const absorbed = clusterColors(
    included.filter(item => item.type === "COLOR").map(item => ({ id: item.id, value: item.value as ColorValue, weight: item.occurrences ?? 1 })),
    tolerance
  );
  const projected = included.filter(item => !absorbed.has(item.id)).map(item => ({ ...item, value: snappedValue(item) }));
  return consistencyScore(buildAuditReport(projected, 4, state.colorStyles.map(s => ({ name: s.name, value: s.value })), state.contrast));
}

// ── Render ────────────────────────────────────────────────────────────────────
/** The report only depends on the scanned values, what is included, the cleanup options and the language, so search, tab and filter changes skip it. */
export function renderAuditIfChanged() {
  const key = [
    state.locale, getColorTolerance(), scaleSnapEl.checked, JSON.stringify(getGridConfig()), state.items.length, state.colorStyles.length,
    state.items.map(item => (item.include ? "1" : "0")).join(""),
  ].join("|");
  if (review.lastAudit && review.lastAudit.items === state.items && review.lastAudit.styles === state.colorStyles && review.lastAudit.contrast === state.contrast && review.lastAudit.key === key) return;
  review.lastAudit = { items: state.items, styles: state.colorStyles, contrast: state.contrast, key };
  renderAuditReport(hasResults(), projectedScore);
}

export function render() {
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

export function renderTextStyleDiagnostics() {
  const loc = state.locale;
  const { textNodesFound, styledSegmentsRead, styleCandidatesGenerated } = state.textStyleDiagnostics;
  typographyDiagnosticsEl.innerHTML = `
    <span><strong>${textNodesFound}</strong> ${escapeHtml(t("diag_text_nodes", loc))}</span>
    <span><strong>${styledSegmentsRead}</strong> ${escapeHtml(t("diag_segments", loc))}</span>
    <span><strong>${styleCandidatesGenerated}</strong> ${escapeHtml(t("diag_candidates", loc))}</span>
  `;
}
