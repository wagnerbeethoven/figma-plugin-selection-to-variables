import { guideText } from "../shared/guide-i18n";
import { t } from "../shared/i18n";
import { migrateNamePrefix, type NamingMode } from "../shared/naming";
import { formatPlanError } from "../shared/plan-errors";
import type { BackendHandlers, BackendMessage } from "../shared/protocol";
import { reconcileReview } from "./review";
import { clearPreviewRecovery, finishScan, renderResultCard, requestPageScan, scheduleImpactPreview, sendPluginMessage, setBusy, showPreviewRecovery, showToast, syncCreateActions } from "./ui-actions";
import { guideResultEl, guideStatusEl, modeStatusEl, namingModeEl, preview, previewEl, repeatedOnlyEl, requests, resultEl, review, state, statusTextEl, summaryEl, type ToastLevel, type UiColorStyle, type UiEffectStyle, type UiItem, type UiPrefs, type UiTextStyle } from "./ui-context";
import { applyPrefs, renderCollectionOptions } from "./ui-destination";
import { renderPreviewEntries } from "./ui-preview";
import { render } from "./ui-render";
import { hasResults, setActiveTab, stepTo } from "./ui-wizard";

// ── Plugin message handler ────────────────────────────────────────────────────
export const messageHandlers: BackendHandlers = {
  "guide-progress"(message) {
    if (message.requestId === undefined || !requests.pending.has(message.requestId)) return;
    guideStatusEl.textContent = message.message; return;
  },
  "guide-summary"(message) {
    if (message.requestId === undefined || !requests.pending.has(message.requestId)) return;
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
    preview.entryCount = message.error ? undefined : (message.entries ?? []).length;
    previewEl.replaceChildren();
    if (message.error) { showPreviewRecovery(formatPlanError(message.errorDetail ?? message.error, state.locale)); }
    else {
      renderPreviewEntries(message.entries ?? []);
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
    const modeChanged = review.lastScannedNaming !== undefined && review.lastScannedNaming !== namingModeEl.value;
    state.items = reconcileReview(message.items as UiItem[], state.items, reviewKey, item => !(semanticNaming && item.type === "STRING"),
      modeChanged ? name => migrateNamePrefix(name, namingModeEl.value as NamingMode) : undefined);
    review.lastScannedNaming = namingModeEl.value;
    state.colorStyles = reconcileReview(Array.isArray(message.colorStyles) ? message.colorStyles as UiColorStyle[] : [], state.colorStyles, (item: UiColorStyle) => item.key);
    state.effectStyles = reconcileReview(Array.isArray(message.effectStyles) ? message.effectStyles as UiEffectStyle[] : [], state.effectStyles, (item: UiEffectStyle) => item.key);
    state.textStyles = reconcileReview(Array.isArray(message.textStyles) ? message.textStyles as UiTextStyle[] : [], state.textStyles, (item: UiTextStyle) => item.key);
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

export function listenForBackend() {
  window.addEventListener("message", (event: MessageEvent) => {
    const message = event.data.pluginMessage as BackendMessage | undefined;
    // Own properties only: a message type such as "toString" must not reach Object.prototype.
    if (!message || !Object.prototype.hasOwnProperty.call(messageHandlers, message.type)) return;
    (messageHandlers[message.type] as (message: BackendMessage) => void)(message);
  });
}
