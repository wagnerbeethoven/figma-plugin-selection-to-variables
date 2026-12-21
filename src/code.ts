import { generateDesignSystem } from "./backend/design-guide";
import { postToUi } from "./backend/post";
import { flattenSelection, setNamingMode } from "./backend/scan-items";
import { applyModeValues } from "./backend/second-mode";
import { isAllowedSelectionNode } from "./backend/style-candidates";
import { beginJournal, journalSize, undoJournal } from "./backend/undo-journal";
import { t } from "./shared/i18n";
import { formatPlanError } from "./shared/plan-errors";
import type { UiMessage } from "./shared/protocol";
import { fontLoads, loadFont } from "./backend/binding";
import { PAGE_SCAN_WARN_NODES, countLayers, postScanResult } from "./backend/scan";
import { AUTO_SCAN_DEBOUNCE_MS, DEFAULT_UI_SIZE, MAXIMIZED_UI_SIZE, currentSelection, operation, postFeedback, session } from "./backend/session";
import { createColorStyles, createEffectStyles, createTextStyles } from "./backend/styles";
import { createVariables, postCollectionsData, previewVariables } from "./backend/variables";

figma.showUI(__html__, {
  width: DEFAULT_UI_SIZE.width,
  height: DEFAULT_UI_SIZE.height,
  themeColors: true
});

postToUi({ type: "backend-ready" });

figma.ui.onmessage = (message) => {
  if (message.type === "preview-variables") {
    // A delayed read must not hold scans or writes in the operation queue.
    void previewVariables(message);
    return;
  }
  // Startup metadata must not hold the operation queue while Figma loads storage
  // or collections. In particular, scanning needs neither of those APIs.
  if (message.type === "load-prefs") {
    void loadStartupData().catch((error) => postFeedback("error", String(error)));
    return;
  }
  if (message.type === "scan-selection" && message.scope) session.scanScope = message.scope;
  const selection = session.scanScope === "page" ? [...figma.currentPage.children] : [...figma.currentPage.selection];
  session.queue = session.queue.then(async () => {
    operation.selection = selection;
    operation.requestId = typeof message.requestId === "number" ? message.requestId : undefined;
    fontLoads.clear();
    operation.failures = [];
    try { await handleMessage(message); }
    finally {
      if (String(message.type).startsWith("create-")) postToUi({ type: "journal-state", count: journalSize() });
      if (typeof message.requestId === "number") postToUi({ type: "operation-complete", requestId: message.requestId, failures: operation.failures });
      operation.requestId = undefined;
    }
  }).catch((error) => postFeedback("error", String(error)));
};

/** The member of the message union handled for one `type` value (some members cover several types). */
type MessageFor<T extends string, U = UiMessage> = U extends { type: infer X } ? (T extends X ? U : never) : never;

type HandlerMap = { [T in UiMessage["type"]]: (message: MessageFor<T>) => void | Promise<void> };

const handlers: HandlerMap = {
  "scan-selection"(message) {
    if (message.namingMode) setNamingMode(message.namingMode);
    if (message.locale) session.locale = message.locale;
    if (session.scanScope === "page" && !message.confirmed) {
      const layers = countLayers(currentSelection());
      if (layers > PAGE_SCAN_WARN_NODES) {
        // Nothing was scanned: keep the scope of the results the UI still shows.
        session.scanScope = session.scannedScope;
        postToUi({ type: "scan-large", layers, requestId: operation.requestId });
        return;
      }
    }
    postFeedback("info", t("backend_scanning", session.locale));
    postScanResult();
    session.scannedScope = session.scanScope;
  },
  "preview-variables": (message) => previewVariables(message),
  async "create-variables"(message) {
    postFeedback("info", t("backend_creating_variables", session.locale));
    await createVariables(message);
  },
  async "create-text-styles"(message) {
    postFeedback("info", t("backend_creating_text_styles", session.locale));
    await createTextStyles(message);
  },
  async "create-color-styles"(message) {
    postFeedback("info", t("backend_creating_color_styles", session.locale));
    await createColorStyles(message);
  },
  async "create-effect-styles"(message) {
    postFeedback("info", t("backend_creating_effect_styles", session.locale));
    await createEffectStyles(message);
  },
  "load-prefs": () => loadStartupData(),
  async "save-prefs"(message) {
    session.autoScan = message.prefs.autoScanSelection;
    if (message.prefs.namingMode) setNamingMode(message.prefs.namingMode);
    if (message.prefs.locale) session.locale = message.prefs.locale;
    await figma.clientStorage.setAsync("ui-prefs", message.prefs);
  },
  "set-mode-base"() {
    session.modeBaseIds = currentSelection().filter(isAllowedSelectionNode).map(node => node.id);
    postToUi({ type: "mode-base-set", count: session.modeBaseIds.length });
  },
  async "apply-mode-values"(message) {
    const result = await applyModeValues({ baseIds: session.modeBaseIds, darkRoots: currentSelection().filter(isAllowedSelectionNode), modeName: message.modeName.trim() || "Dark", flatten: flattenSelection });
    postToUi({ type: "mode-values-result", ...result });
    postFeedback(result.error ? "warning" : "success", result.error ? t(result.error, session.locale) : t("backend_mode_done", session.locale, result));
  },
  "begin-application"() { beginJournal(); },
  async "undo-application"() {
    const result = await undoJournal();
    postToUi({ type: "undo-result", ...result });
    postToUi({ type: "journal-state", count: journalSize() });
    postFeedback("success", t("backend_undo_done", session.locale, result));
  },
  "resize-window"(message) {
    const size = message.mode === "maximized" ? MAXIMIZED_UI_SIZE : DEFAULT_UI_SIZE;
    figma.ui.resize(size.width, size.height);
  },
  async "generate-design-system"(message) {
    postFeedback("info", t("backend_generating_design_system", session.locale));
    if (message.locale) session.locale = message.locale;
    await generateDesignSystem(message, { loadFont, postFeedback, requestId: () => operation.requestId });
  },
  "open-url"(message) {
    if (typeof message.url === "string" && message.url.startsWith("https://")) figma.openExternal(message.url);
  } };

const handleMessage = async (message: UiMessage) => {
  try {
    // Own properties only: a crafted `type` such as "toString" must not reach Object.prototype.
    if (!Object.prototype.hasOwnProperty.call(handlers, message.type)) return;
    await (handlers[message.type] as (m: UiMessage) => void | Promise<void>)(message);
  } catch (error) {
    const messageText = formatPlanError(error, session.locale);
    figma.notify(messageText);
    postFeedback("error", messageText);
  } finally { operation.selection = null; }
};

figma.on("selectionchange", () => {
  postToUi({
    type: "selection-updated",
    selectionCount: figma.currentPage.selection.length
  });

  if (session.autoScan) {
    // Following the selection is an explicit opt-in, so it replaces a page-wide scope.
    session.scanScope = "selection";
    scheduleAutoScan();
  }
});

function scheduleAutoScan() {
  if (session.scanTimer !== undefined) {
    clearTimeout(session.scanTimer);
  }

  session.scanTimer = setTimeout(() => {
    session.scanTimer = undefined;
    session.queue = session.queue.then(() => postScanResult(true)).catch((error) => postFeedback("error", String(error)));
  }, AUTO_SCAN_DEBOUNCE_MS) as unknown as number;
}


async function loadStartupData() {
  const prefs = await figma.clientStorage.getAsync("ui-prefs");
  session.autoScan = Boolean(prefs && prefs.autoScanSelection);
  postToUi({ type: "prefs-loaded", prefs: prefs ?? {} });
  // Collections populate a destination selector; failures cannot disable scan.
  await postCollectionsData();
}
