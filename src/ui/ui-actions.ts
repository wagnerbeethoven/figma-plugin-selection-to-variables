import { t } from "../shared/i18n";
import { actionTargetEls, createApplyButtonEl, createButtonEl, creationEmptyEl, exportButtonEl, generateButtonEl, namingModeEl, nextButtonEl, preview, previewEl, requests, resultEl, scanButtonEl, scanPageButtonEl, state, statusDotEl, statusTextEl, summaryEl, toastEl, windowToggleButtonEl, type ActionTarget, type ToastLevel } from "./ui-context";
import { getCollectionName, getModeName, persistPrefs } from "./ui-destination";
import { getPlanOptions } from "./ui-options";
import { renderDesignGuide } from "./ui-render";
import { hasResults, syncStepUI, updateReviewCount } from "./ui-wizard";

export function finishScan(requestId = requests.activeScan) {
  if (requestId === undefined || requestId !== requests.activeScan) return;
  requests.pending.delete(requestId);
  requests.activeScan = undefined;
  if (requests.scanRecoveryTimer !== undefined) window.clearTimeout(requests.scanRecoveryTimer);
  requests.scanRecoveryTimer = undefined;
  if (!requests.pending.size) setBusy(false);
}

export function requestPageScan(confirmed: boolean) {
  setBusy(true, "scan", t("backend_scanning", state.locale));
  summaryEl.textContent = "";
  sendPluginMessage({ type: "scan-selection", scope: "page", confirmed, locale: state.locale, namingMode: namingModeEl.value });
}

export function setBusy(busy: boolean, action: "scan" | "create" | "create-apply" | null = null, label?: string) {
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

export function showToast(level: ToastLevel, message: string) {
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

export function scheduleImpactPreview() {
  clearPreviewRecovery();
  preview.valid = false;
  preview.entryCount = undefined;
  preview.requestId = ++requests.next;
  syncCreateActions();
  if (preview.timer !== undefined) window.clearTimeout(preview.timer);
  if (state.currentStep === 3 && !state.busy) preview.timer = window.setTimeout(requestImpactPreview, 150);
}

export function requestImpactPreview() {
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

export function clearPreviewRecovery() {
  previewEl.setAttribute("aria-busy", "false");
  if (preview.recoveryTimer !== undefined) window.clearTimeout(preview.recoveryTimer);
  preview.recoveryTimer = undefined;
}

export function showPreviewRecovery(message: string) {
  previewEl.setAttribute("aria-busy", "false");
  previewEl.replaceChildren();
  const recovery = document.createElement("div"); recovery.className = "preview-recovery";
  const text = document.createElement("p"); text.textContent = message;
  const retry = document.createElement("button"); retry.className = "btn-ghost"; retry.textContent = t("preview_retry", state.locale);
  retry.addEventListener("click", () => { requestImpactPreview(); previewEl.setAttribute("tabindex", "-1"); previewEl.focus(); });
  recovery.append(text, retry);
  previewEl.append(recovery);
}

export function requestVariableCreation(bindToSelection: boolean) {
  sendPluginMessage({
    type: "create-variables",
    collectionName: getCollectionName(),
    modeName: getModeName(),
    bindToSelection,
    items: state.items,
    ...getPlanOptions(),
  });
}

export function requestTextStyleCreation(applyToSelection: boolean) {
  sendPluginMessage({
    type: "create-text-styles",
    applyToSelection,
    styles: state.textStyles.filter((s) => s.include).map((s) => ({ key: s.key, name: s.name }))
  });
}

export function requestColorStyleCreation(applyToSelection: boolean) {
  sendPluginMessage({
    type: "create-color-styles",
    applyToSelection,
    styles: state.colorStyles.filter((s) => s.include).map((s) => ({ key: s.key, name: s.name }))
  });
}

export function requestEffectStyleCreation(applyToSelection: boolean) {
  sendPluginMessage({
    type: "create-effect-styles",
    applyToSelection,
    styles: state.effectStyles.filter((s) => s.include).map((s) => ({ key: s.key, name: s.name }))
  });
}

/** One card per created target: a title and one figure per kind of outcome. Kinds the step did not report are left out. */
export function renderResultCard(message: { target?: string; created?: number; reused?: number; updated?: number; linked?: number; applied?: number }) {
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

export function requestSelectedCreation(applyToSelection: boolean) {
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

export function syncCreateActions() {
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

export function getNonEmptyCreationTargets(): ActionTarget[] {
  return getSelectedActionTargets().filter(target => {
    if (target === "variables") return state.items.some(item => item.include) && (!preview.valid || preview.entryCount !== 0);
    const styles = target === "text-styles" ? state.textStyles : target === "color-styles" ? state.colorStyles : state.effectStyles;
    return styles.some(item => item.include);
  });
}

export function getSelectedActionTargets(): ActionTarget[] {
  return actionTargetEls
    .filter((input) => input.checked)
    .map((input) => input.value)
    .filter((value): value is ActionTarget =>
      value === "variables" || value === "text-styles" || value === "color-styles" || value === "effect-styles"
    );
}

export function sendPluginMessage(message: Record<string, unknown>) {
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

export function syncWindowToggleLabel() {
  windowToggleButtonEl.textContent = state.isMaximized ? t("btn_restore", state.locale) : t("btn_maximize", state.locale);
  windowToggleButtonEl.setAttribute("aria-pressed", String(state.isMaximized));
}
