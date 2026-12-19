import { collectContrast } from "./contrast-scan";
import type { ContrastScan } from "./contrast";
import { applyNewVariableMeta } from "./variable-meta";
import { beginJournal, journalNode, journalSize, undoJournal } from "./undo-journal";
import { applyModeValues, ensureMode } from "./second-mode";
import { flattenSelection, collectColorItems, collectTextItems, collectSizeItems, setNamingMode, type RawItem, type ItemGroup } from "./scan-items";
import { generateDesignSystem, type GenerateDesignSystemPayload } from "./design-guide";
import { PlanError, formatPlanError } from "./plan-errors";
import { buildVariablePlan, resolveAliasValue, type VariableSnapshot } from "./variable-plan";
import { primitiveName, disambiguateTokenNames, type NamingMode, type TokenBinding } from "./naming";
import { selectReviewedCandidates } from "./operations";
import { buildVariableLookupKey, type GridConfig, type VariableKind } from "./shared";
import { type Locale, t } from "./i18n";
import { applyTextStyleSignature, cloneEffects, collectColorStyleCandidatesFromNodes, collectEffectStyleCandidatesFromNodes, collectTextStyleCandidatesFromNodes, emptyTextStyleDiagnostics, isAllowedSelectionNode, serializeEffects, type ColorStyleCandidate, type EffectStyleCandidate, type TextStyleCandidate, type TextStyleDiagnostics } from "./style-candidates";
import { hasEffectOffset, hasUniformCornerRadius, isRgbaValue, isSupportedVariableKind, numberKey, rgbaKey, solidPaintFromRgba, stringKey, type RgbaValue } from "./value-helpers";






type VariableDraft = {
  occurrences?: number;
  category?: string;
  primitiveName?: string;
  bindings?: TokenBinding[];
  id: string;
  include: boolean;
  group: ItemGroup;
  name: string;
  type: VariableKind;
  value: RgbaValue | string | number;
};

type ScanPayload = {
  requestId?: number;
  type: "scan-result";
  items: RawItem[];
  contrast?: ContrastScan;
  colorStyles: Array<{
    key: string;
    name: string;
    category: string;
    value: RgbaValue;
    occurrences: number;
  }>;
  effectStyles: Array<{
    key: string;
    name: string;
    category: string;
    effects: Array<Record<string, unknown>>;
    occurrences: number;
  }>;
  textStyles: Array<{
    key: string;
    name: string;
    occurrences: number;
    signature: {
      fontName: {
        family: string;
        style: string;
      };
      fontSize: number;
      lineHeight: {
        unit: string;
        value?: number;
      };
      letterSpacing: {
        unit: string;
        value: number;
      };
      paragraphSpacing: number;
      textCase: string;
      textDecoration: string;
    };
  }>;
  selectionCount: number;
  repeatedCount: number;
  textStyleDiagnostics: TextStyleDiagnostics;
  selectedNodeTypes: string[];
  acceptedNodeTypes: string[];
};

type FeedbackPayload = {
  type: "action-feedback";
  level: "info" | "success" | "warning" | "error";
  message: string;
};

type BackendReadyPayload = {
  type: "backend-ready";
};

type CollectionsLoadedPayload = {
  type: "collections-loaded";
  collections: Array<{
    name: string;
    modes: string[];
  }>;
};

type TextStylesResultPayload = {
  type: "text-styles-result";
  textStyles: ScanPayload["textStyles"];
  textStyleDiagnostics: {
    textNodesFound: number;
    styledSegmentsRead: number;
    styleCandidatesGenerated: number;
  };
};

type ColorStylesResultPayload = {
  type: "color-styles-result";
  colorStyles: ScanPayload["colorStyles"];
};

type EffectStylesResultPayload = {
  type: "effect-styles-result";
  effectStyles: ScanPayload["effectStyles"];
};


type CreatePayload = {
  type: "create-variables" | "preview-variables";
  collectionName: string;
  modeName: string;
  bindToSelection: boolean;
  items: VariableDraft[];
  namingMode?: NamingMode;
  gridConfig?: GridConfig;
  colorAliasEnabled?: boolean;
  colorTolerance?: number;
  scaleSnap?: boolean;
  matchExisting?: boolean;
  primitiveStyle?: "value" | "scale";
};

type CreateTextStylesPayload = {
  type: "create-text-styles";
  applyToSelection: boolean;
  styles?: Array<{
    key: string;
    name: string;
  }>;
};

type CreateColorStylesPayload = {
  type: "create-color-styles";
  applyToSelection: boolean;
  styles?: Array<{
    key: string;
    name: string;
  }>;
};

type CreateEffectStylesPayload = {
  type: "create-effect-styles";
  applyToSelection: boolean;
  styles?: Array<{
    key: string;
    name: string;
  }>;
};

type ScanRequest = {
  namingMode?: NamingMode;
  type: "scan-selection";
  locale?: Locale;
  /** "page" scans every top-level layer of the current page. Later operations keep using that scope until the next scan. */
  scope?: "selection" | "page";
  /** Set after the user accepted the warning shown for very large pages. */
  confirmed?: boolean;
};

/** Above this many layers a page scan asks for confirmation, because scanning runs on the plugin's main thread. */
const PAGE_SCAN_WARN_NODES = 3000;

function countLayers(nodes: readonly SceneNode[]): number {
  let total = 0;
  const stack: SceneNode[] = [...nodes];
  while (stack.length) {
    const node = stack.pop()!;
    total++;
    if ("children" in node) for (const child of node.children) stack.push(child);
  }
  return total;
}

type LoadPrefsRequest = {
  type: "load-prefs";
};

type SavePrefsRequest = {
  type: "save-prefs";
  prefs: {
    namingMode?: NamingMode;
    collectionName: string;
    modeName: string;
    repeatedOnly: boolean;
    autoScanSelection: boolean;
    locale?: Locale;
  };
};

type ModeRequest = { type: "set-mode-base" } | { type: "apply-mode-values"; modeName: string };

type JournalRequest = { type: "begin-application" | "undo-application" };

type ResizeWindowRequest = {
  type: "resize-window";
  mode: "default" | "maximized";
};

type OpenUrlRequest = {
  type: "open-url";
  url: string;
};

/** State that lives as long as the plugin is open. */
const session = {
  locale: "en" as Locale,
  autoScan: false,
  scanTimer: undefined as number | undefined,
  queue: Promise.resolve() as Promise<void>,
  /** "page" scans every top-level layer; later operations keep that scope until the next scan. */
  scanScope: "selection" as "selection" | "page",
  scannedScope: "selection" as "selection" | "page",
  modeBaseIds: [] as string[],
};

/** State of the message being handled; reset for every message. */
const operation = {
  requestId: undefined as number | undefined,
  selection: null as readonly SceneNode[] | null,
  failures: [] as Array<{ target: string; field: string; reason: string }>,
};

const AUTO_SCAN_DEBOUNCE_MS = 180;
const DEFAULT_UI_SIZE = { width: 560, height: 720 };
const MAXIMIZED_UI_SIZE = { width: 920, height: 900 };

figma.showUI(__html__, {
  width: DEFAULT_UI_SIZE.width,
  height: DEFAULT_UI_SIZE.height,
  themeColors: true
});

figma.ui.postMessage({ type: "backend-ready" } as BackendReadyPayload);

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
      if (String(message.type).startsWith("create-")) figma.ui.postMessage({ type: "journal-state", count: journalSize() });
      if (typeof message.requestId === "number") figma.ui.postMessage({ type: "operation-complete", requestId: message.requestId, failures: operation.failures });
      operation.requestId = undefined;
    }
  }).catch((error) => postFeedback("error", String(error)));
};

function currentSelection() { return operation.selection ?? figma.currentPage.selection; }

type PluginMessage =
  | ScanRequest
  | CreatePayload
  | CreateTextStylesPayload
  | CreateColorStylesPayload
  | CreateEffectStylesPayload
  | GenerateDesignSystemPayload
  | LoadPrefsRequest
  | SavePrefsRequest
  | JournalRequest
  | ModeRequest
  | ResizeWindowRequest
  | OpenUrlRequest;

/** The member of the message union handled for one `type` value (some members cover several types). */
type MessageFor<T extends string, U = PluginMessage> = U extends { type: infer X } ? (T extends X ? U : never) : never;
type HandlerMap = { [T in PluginMessage["type"]]: (message: MessageFor<T>) => void | Promise<void> };

const handlers: HandlerMap = {
  "scan-selection"(message) {
    if (message.namingMode) setNamingMode(message.namingMode);
    if (message.locale) session.locale = message.locale;
    if (session.scanScope === "page" && !message.confirmed) {
      const layers = countLayers(currentSelection());
      if (layers > PAGE_SCAN_WARN_NODES) {
        // Nothing was scanned: keep the scope of the results the UI still shows.
        session.scanScope = session.scannedScope;
        figma.ui.postMessage({ type: "scan-large", layers, requestId: operation.requestId });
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
    figma.ui.postMessage({ type: "mode-base-set", count: session.modeBaseIds.length });
  },
  async "apply-mode-values"(message) {
    const result = await applyModeValues({ baseIds: session.modeBaseIds, darkRoots: currentSelection().filter(isAllowedSelectionNode), modeName: message.modeName.trim() || "Dark", flatten: flattenSelection });
    figma.ui.postMessage({ type: "mode-values-result", ...result });
    postFeedback(result.error ? "warning" : "success", result.error ? t(result.error, session.locale) : t("backend_mode_done", session.locale, result));
  },
  "begin-application"() { beginJournal(); },
  async "undo-application"() {
    const result = await undoJournal();
    figma.ui.postMessage({ type: "undo-result", ...result });
    figma.ui.postMessage({ type: "journal-state", count: journalSize() });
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
  },
};

const handleMessage = async (message: PluginMessage) => {
  try {
    // Own properties only: a crafted `type` such as "toString" must not reach Object.prototype.
    if (!Object.prototype.hasOwnProperty.call(handlers, message.type)) return;
    await (handlers[message.type] as (m: PluginMessage) => void | Promise<void>)(message);
  } catch (error) {
    const messageText = formatPlanError(error, session.locale);
    figma.notify(messageText);
    postFeedback("error", messageText);
  } finally { operation.selection = null; }
};

figma.on("selectionchange", () => {
  figma.ui.postMessage({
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

function postScanResult(silent = false) {
  if (currentSelection().length === 0) {
    postFeedback("warning", t("backend_select_layer", session.locale));
    return;
  }

  const { items, colorStyles, effectStyles, textStyles, textStyleDiagnostics, selectedNodeTypes, acceptedNodeTypes, contrast } = scanSelection(silent);
  const response: ScanPayload = {
    requestId: operation.requestId,
    type: "scan-result",
    items,
    contrast,
    colorStyles: serializeColorStyles(colorStyles),
    effectStyles: serializeEffectStyles(effectStyles),
    textStyles: serializeTextStyles(textStyles),
    selectionCount: currentSelection().length,
    repeatedCount: items.filter((item) => item.occurrences > 1).length,
    textStyleDiagnostics,
    selectedNodeTypes,
    acceptedNodeTypes
  };
  figma.ui.postMessage(response);

  postFeedback(
    "success",
    t("backend_scan_complete", session.locale, {
      items: items.length,
      colorStyles: colorStyles.length,
      effectStyles: effectStyles.length,
      textStyles: textStyles.length,
      layers: acceptedNodeTypes.length
    })
  );
}

function scanSelection(silent = false): {
  items: RawItem[];
  colorStyles: ColorStyleCandidate[];
  effectStyles: EffectStyleCandidate[];
  textStyles: TextStyleCandidate[];
  textStyleDiagnostics: TextStyleDiagnostics;
  selectedNodeTypes: string[];
  acceptedNodeTypes: string[];
  contrast?: ContrastScan;
} {
  const selection = currentSelection();
  const selectedNodeTypes = selection.map((node) => node.type);
  if (selection.length === 0) {
    if (!silent) {
      figma.notify(t("backend_select_node", session.locale));
    }
    return {
      items: [],
      colorStyles: [],
      effectStyles: [],
      textStyles: [],
      textStyleDiagnostics: emptyTextStyleDiagnostics(),
      selectedNodeTypes,
      acceptedNodeTypes: []
    };
  }

  const validSelection = selection.filter(isAllowedSelectionNode);
  if (validSelection.length === 0) {
    const warning = t("backend_select_frame", session.locale);
    if (!silent) {
      figma.notify(warning);
    }
    postFeedback("warning", warning);
    return {
      items: [],
      colorStyles: [],
      effectStyles: [],
      textStyles: [],
      textStyleDiagnostics: emptyTextStyleDiagnostics(),
      selectedNodeTypes,
      acceptedNodeTypes: []
    };
  }

  if (validSelection.length !== selection.length) {
    postFeedback("warning", t("backend_ignored_layers", session.locale));
  }

  const items = new Map<string, RawItem>();
  const entries = flattenSelection(validSelection);
  for (const { node, trail } of entries) {
    collectColorItems(node, items, trail);
    collectSizeItems(node, items, trail);
    if (node.type === "TEXT") collectTextItems(node, items, trail);
  }
  const colorStyles = collectColorStyleCandidatesFromNodes(validSelection, entries);
  const effectStyles = collectEffectStyleCandidatesFromNodes(validSelection, entries);
  const textStyleResult = collectTextStyleCandidatesFromNodes(validSelection, entries);
  return {
    items: disambiguateTokenNames([...items.values()].sort((a, b) => {
      if (b.occurrences !== a.occurrences) {
        return b.occurrences - a.occurrences;
      }
      return a.name.localeCompare(b.name);
    })),
    colorStyles,
    effectStyles,
    textStyles: textStyleResult.candidates,
    contrast: collectContrast(entries),
    textStyleDiagnostics: textStyleResult.diagnostics,
    selectedNodeTypes,
    acceptedNodeTypes: validSelection.map((node) => node.type)
  };
}

async function getOrCreatePrimitivesCollection(): Promise<{ collection: VariableCollection; modeId: string }> {
  const collection = await findOrCreateCollection("Primitives");
  const modeId = ensureMode(collection, "Value");
  return { collection, modeId };
}

async function prepareVariablePlan(payload: CreatePayload) {
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  const allVars = await figma.variables.getLocalVariablesAsync();
  const collectionName = payload.collectionName.trim() || "Selection Variables";
  const modeName = payload.modeName.trim() || "Base";
  const target = collections.find(c => c.name === collectionName);
  const modeId = target?.modes.find(m => m.name === modeName)?.modeId;
  const primitives = collections.find(c => c.name === "Primitives");
  const rootMode = primitives?.modes.find(m => m.name === "Value")?.modeId ?? primitives?.modes[0]?.modeId;
  const snapshot = (collectionId: string | undefined, mode: string | undefined): VariableSnapshot[] => allVars.filter(v => v.variableCollectionId === collectionId).map(v => ({ id: v.id, name: v.name, type: v.resolvedType, value: mode ? v.valuesByMode[mode] : undefined }));
  let library: VariableSnapshot[] = [];
  if (payload.matchExisting) {
    const byId = new Map(allVars.map(v => [v.id, v]));
    const collectionById = new Map(collections.map(c => [c.id, c]));
    const modeFor = (v: Variable) => collectionById.get(v.variableCollectionId)?.modes[0]?.modeId;
    const resolved = allVars.map(v => {
      let value: unknown; try { value = resolveAliasValue(v, byId, modeFor); } catch { value = undefined; }
      return { id: v.id, name: v.name, type: v.resolvedType as string, value, primitive: collectionById.get(v.variableCollectionId)?.name === "Primitives" };
    }).filter(v => v.value !== undefined);
    // Designer-made variables first, generated primitives last.
    library = [...resolved.filter(v => !v.primitive), ...resolved.filter(v => v.primitive)].map(({ primitive, ...rest }) => rest);
  }
  const plan = buildVariablePlan(payload.items, payload, snapshot(target?.id, modeId), snapshot(primitives?.id, rootMode), library);
  return { plan, collectionName, modeName, allVars };
}

async function previewVariables(payload: CreatePayload & { requestId?: number }) {
  const requestId = payload.requestId;
  try {
    const { plan } = await prepareVariablePlan(payload);
    figma.ui.postMessage({ type: "creation-preview", entries: plan.map(entry => ({ name: entry.name, action: entry.action, primitive: entry.rootName, linked: entry.linkedName, matchedFrom: entry.matchedFrom })), requestId });
  } catch (error) {
    figma.ui.postMessage({ type: "creation-preview", error: formatPlanError(error, session.locale), errorDetail: error instanceof PlanError ? error.detail() : undefined, requestId });
  } finally {
    if (typeof requestId === "number") figma.ui.postMessage({ type: "operation-complete", requestId, failures: [] });
  }
}

/** Where a token was seen, for the description of the variable created from it: up to three source layers and the number of uses. */
function describeSources(item: { sources?: string[]; occurrences?: number }): string | undefined {
  const sources = (item.sources ?? []).filter(Boolean);
  if (!sources.length) return undefined;
  const shown = sources.slice(0, 3).map(source => source.split(" > ").slice(-2).join(" > ")).join("; ") + (sources.length > 3 ? "…" : "");
  return t("variable_desc_used", session.locale, { sources: shown, count: item.occurrences ?? sources.length });
}

/** Complete preflight before creating collections, modes or variables. */
async function createVariables(payload: CreatePayload) {
  const { plan, collectionName, modeName, allVars } = await prepareVariablePlan(payload);
  if (!plan.length) { postFeedback("warning", t("backend_no_checked", session.locale)); return; }
  const collection = await findOrCreateCollection(collectionName);
  const modeId = ensureMode(collection, modeName);
  const primitives = plan.some(entry => entry.rootName) ? await getOrCreatePrimitivesCollection() : null;
  const rootsByName = new Map(allVars.filter(v => v.variableCollectionId === primitives?.collection.id).map(v => [v.name, v]));
  const byName = new Map(allVars.filter(v => v.variableCollectionId === collection.id).map(v => [v.name, v]));
  const createdVariables = new Map<string, Variable>();
  const includedItems = payload.items.filter(item => item.include);
  const primitiveStats = { primitivesCreated: 0 };
  let created = 0, reused = 0, updated = 0;
  let linked = 0;
  for (const entry of plan) {
    if (entry.action === "link") {
      const existingVariable = allVars.find(v => v.id === entry.linkedId);
      if (existingVariable) { createdVariables.set(entry.item.id, existingVariable); linked++; }
      continue;
    }
    let value = entry.value as VariableValue;
    if (entry.rootName && primitives) {
      let root = rootsByName.get(entry.rootName);
      if (!root) { root = figma.variables.createVariable(entry.rootName, primitives.collection, entry.item.type); root.setValueForMode(primitives.modeId, value); applyNewVariableMeta(root, { type: entry.item.type, category: entry.item.category, primitive: true, description: t("variable_desc_primitive", session.locale) }); rootsByName.set(entry.rootName, root); primitiveStats.primitivesCreated++; }
      value = { type: "VARIABLE_ALIAS", id: root.id };
    }
    let variable = byName.get(entry.name);
    if (!variable) { variable = figma.variables.createVariable(entry.name, collection, entry.item.type); applyNewVariableMeta(variable, { type: entry.item.type, category: entry.item.category, roleVotes: entry.item.roleVotes, roleEdited: entry.item.roleEdited, description: describeSources(entry.item) }); byName.set(entry.name, variable); created++; }
    else if (entry.action === "update") updated++;
    else reused++;
    if (entry.action !== "reuse") variable.setValueForMode(modeId, value);
    createdVariables.set(entry.item.id, variable);
  }

  let bound = 0;
  if (payload.bindToSelection) {
    bound = bindVariablesToSelection(includedItems, createdVariables);
  }

  const bindMessage = payload.bindToSelection
    ? t("backend_variables_bindings", session.locale, { bound })
    : "";
  const primitivesMessage = primitiveStats.primitivesCreated > 0
    ? t("backend_primitives_created", session.locale, { count: primitiveStats.primitivesCreated, collection: "Primitives" })
    : "";
  figma.notify(t("backend_variables_created", session.locale, { created, reused, collection: collectionName }) + bindMessage + primitivesMessage);
  postFeedback(
    "success",
    t("backend_variables_created", session.locale, { created, reused, collection: collectionName }) + bindMessage + primitivesMessage
  );
  figma.ui.postMessage({ type: "creation-summary", target: "create_variables", created, reused, updated, linked, applied: bound, primitivesCreated: primitiveStats.primitivesCreated });
  await postCollectionsData();
}

type StyleVariableLookup = {
  colorByValue: Map<string, Variable>;
  colorByName: Map<string, Variable>;
  floatByValue: Map<string, Variable>;
  floatByPurpose: Map<string, Variable>;
  stringByValue: Map<string, Variable>;
};

type LocalStyle = TextStyle | PaintStyle | EffectStyle;

async function getStyleVariableLookup(): Promise<StyleVariableLookup> {
  const prefs = await figma.clientStorage.getAsync("ui-prefs");
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  const collectionById = new Map(collections.map((collection) => [collection.id, collection]));
  const preferredCollection =
    prefs && typeof prefs.collectionName === "string"
      ? collections.find((collection) => collection.name === prefs.collectionName)
      : undefined;
  const preferredModeId = preferredCollection
    ? preferredCollection.modes.find((mode) => mode.name === (prefs && prefs.modeName))?.modeId ?? preferredCollection.modes[0]?.modeId
    : undefined;

  const variables = (await figma.variables.getLocalVariablesAsync())
    .filter((variable) => isSupportedVariableKind(variable.resolvedType))
    .sort((a, b) => {
      const aPreferred = a.variableCollectionId === preferredCollection?.id ? 1 : 0;
      const bPreferred = b.variableCollectionId === preferredCollection?.id ? 1 : 0;
      return bPreferred - aPreferred;
    });

  const lookup: StyleVariableLookup = {
    colorByValue: new Map(),
    colorByName: new Map(),
    floatByValue: new Map(),
    floatByPurpose: new Map(),
    stringByValue: new Map()
  };

  const variablesById = new Map(variables.map(variable => [variable.id, variable]));
  const modeFor = (variable: Variable) => {
    if (variable.variableCollectionId === preferredCollection?.id) return preferredModeId;
    const collection = collectionById.get(variable.variableCollectionId);
    return collection?.name === "Primitives" ? collection.modes.find(mode => mode.name === "Value")?.modeId ?? collection.modes[0]?.modeId : collection?.modes[0]?.modeId;
  };
  for (const variable of variables) {
    const collection = collectionById.get(variable.variableCollectionId);
    const modeId =
      variable.variableCollectionId === preferredCollection?.id
        ? preferredModeId
        : collection?.modes[0]?.modeId;

    if (!modeId) {
      continue;
    }

    let value: unknown;
    try { value = resolveAliasValue(variable, variablesById, modeFor); }
    catch (error) { recordFailure(variable.name, "alias", error); continue; }
    if (value === undefined && typeof variable.valuesByMode[modeId] === "object") {
      recordFailure(variable.name, "alias", "Alias target or mode is unavailable."); continue;
    }
    if (variable.resolvedType === "COLOR" && isRgbaValue(value as VariableValue)) {
      const key = rgbaKey(value as RgbaValue);
      lookup.colorByName.set(variable.name, variable);
      if (!variable.name.startsWith("semantic/") && !lookup.colorByValue.has(key)) {
        lookup.colorByValue.set(key, variable);
      }
      continue;
    }

    if (variable.resolvedType === "FLOAT" && typeof value === "number") {
      const key = numberKey(value);
      const purpose = ["typography/font-size", "typography/line-height", "typography/letter-spacing", "typography/paragraph-spacing", "spacing", "radius", "size"].find(p => variable.name.startsWith("primitive/" + p + "/") || variable.name.startsWith("semantic/" + p + "/"));
      if (purpose && !lookup.floatByPurpose.has(purpose + ":" + key)) lookup.floatByPurpose.set(purpose + ":" + key, variable);
      if (!purpose && !lookup.floatByValue.has(key)) {
        lookup.floatByValue.set(key, variable);
      }
      continue;
    }

    if (variable.resolvedType === "STRING" && typeof value === "string") {
      const key = stringKey(value);
      if (!lookup.stringByValue.has(key)) {
        lookup.stringByValue.set(key, variable);
      }
    }
  }

  return lookup;
}

function getRenamedStyleMap(styles?: Array<{ key: string; name: string }>) {
  return new Map((styles ?? []).map((style) => [style.key, style.name]));
}

function getLocalStylesByName<T extends LocalStyle>(styles: T[]) {
  const map = new Map<string, T>();
  for (const style of styles) {
    map.set(style.name, style);
  }
  return map;
}

function getOrCreateStyleByName<T extends LocalStyle>(
  existingStyles: Map<string, T>,
  styleName: string,
  createStyle: () => T,
) {
  let style = existingStyles.get(styleName);
  const created = !style;

  if (!style) {
    style = createStyle();
    style.name = styleName;
    existingStyles.set(styleName, style);
  }

  return {
    style,
    created
  };
}

function bindVariablesToTextStyle(style: TextStyle, candidate: TextStyleCandidate, lookup: StyleVariableLookup) {
  const fontSizeVariable = lookup.floatByPurpose.get("typography/font-size:" + numberKey(candidate.signature.fontSize)) ?? lookup.floatByValue.get(numberKey(candidate.signature.fontSize));
  if (fontSizeVariable) {
    safeBindTextStyleVariable(style, "fontSize", fontSizeVariable);
  }

  if (candidate.signature.lineHeight.unit === "PIXELS" && typeof candidate.signature.lineHeight.value === "number") {
    const lineHeightVariable = lookup.floatByPurpose.get("typography/line-height:" + numberKey(candidate.signature.lineHeight.value)) ?? lookup.floatByValue.get(numberKey(candidate.signature.lineHeight.value));
    if (lineHeightVariable) {
      safeBindTextStyleVariable(style, "lineHeight", lineHeightVariable);
    }
  }

  if (candidate.signature.letterSpacing.unit === "PIXELS" || candidate.signature.letterSpacing.unit === "PERCENT") {
    const letterSpacingVariable = lookup.floatByValue.get(numberKey(candidate.signature.letterSpacing.value));
    if (letterSpacingVariable) {
      safeBindTextStyleVariable(style, "letterSpacing", letterSpacingVariable);
    }
  }

  if (candidate.signature.paragraphSpacing > 0) {
    const paragraphSpacingVariable = lookup.floatByValue.get(numberKey(candidate.signature.paragraphSpacing));
    if (paragraphSpacingVariable) {
      safeBindTextStyleVariable(style, "paragraphSpacing", paragraphSpacingVariable);
    }
  }

  const fontFamilyVariable = lookup.stringByValue.get(stringKey(candidate.signature.fontName.family));
  if (fontFamilyVariable) {
    safeBindTextStyleVariable(style, "fontFamily", fontFamilyVariable);
  }

  const fontStyleVariable = lookup.stringByValue.get(stringKey(candidate.signature.fontName.style));
  if (fontStyleVariable) {
    safeBindTextStyleVariable(style, "fontStyle", fontStyleVariable);
  }
}

function buildPaintStylePaints(candidate: ColorStyleCandidate, lookup: StyleVariableLookup): Paint[] {
  const basePaint = solidPaintFromRgba(candidate.value);
  const colorVariable = lookup.colorByName.get("semantic/" + candidate.name) ?? lookup.colorByName.get("semantic/" + candidate.name + "/default") ?? lookup.colorByValue.get(rgbaKey(candidate.value));
  if (!colorVariable) {
    return [basePaint];
  }

  return [figma.variables.setBoundVariableForPaint(basePaint, "color", colorVariable)];
}

function buildEffectStyleEffects(candidate: EffectStyleCandidate, lookup: StyleVariableLookup): Effect[] {
  return cloneEffects(candidate.effects).map((effect) => bindVariablesToEffect(effect, lookup));
}

function bindVariablesToEffect(effect: Effect, lookup: StyleVariableLookup): Effect {
  let currentEffect = effect;

  if ("color" in currentEffect && isRgbaValue(currentEffect.color)) {
    const colorVariable = lookup.colorByValue.get(rgbaKey(currentEffect.color));
    if (colorVariable) {
      currentEffect = safeBindEffectVariable(currentEffect, "color", colorVariable);
    }
  }

  if ("radius" in currentEffect && typeof currentEffect.radius === "number") {
    const radiusVariable = lookup.floatByValue.get(numberKey(currentEffect.radius));
    if (radiusVariable) {
      currentEffect = safeBindEffectVariable(currentEffect, "radius", radiusVariable);
    }
  }

  if ("spread" in currentEffect && typeof currentEffect.spread === "number") {
    const spreadVariable = lookup.floatByValue.get(numberKey(currentEffect.spread));
    if (spreadVariable) {
      currentEffect = safeBindEffectVariable(currentEffect, "spread", spreadVariable);
    }
  }

  if (hasEffectOffset(currentEffect)) {
    const offset = currentEffect.offset;

    if (typeof offset.x === "number") {
      const offsetXVariable = lookup.floatByValue.get(numberKey(offset.x));
      if (offsetXVariable) {
        currentEffect = safeBindEffectVariable(currentEffect, "offsetX", offsetXVariable);
      }
    }

    if (typeof offset.y === "number") {
      const offsetYVariable = lookup.floatByValue.get(numberKey(offset.y));
      if (offsetYVariable) {
        currentEffect = safeBindEffectVariable(currentEffect, "offsetY", offsetYVariable);
      }
    }
  }

  return currentEffect;
}

function recordFailure(target: string, field: string, error: unknown) {
  operation.failures.push({ target, field, reason: error instanceof Error ? error.message : String(error) });
}

const fontLoads = new Map<string, Promise<void>>();
function loadFont(font: FontName): Promise<void> {
  const key = JSON.stringify(font);
  let pending = fontLoads.get(key);
  if (!pending) { pending = figma.loadFontAsync(font); fontLoads.set(key, pending); }
  return pending;
}

function safeBindTextRange(node: TextNode, field: "fontSize" | "lineHeight", variable: Variable): boolean {
  if (!node.characters.length) { recordFailure(node.name, field, "Text layer is empty."); return false; }
  try { node.setRangeBoundVariable(0, node.characters.length, field, variable); return true; }
  catch (error) { recordFailure(node.name, field, error); return false; }
}

function safeBind(node: SceneNode, field: VariableBindableNodeField, variable: Variable): boolean {
  try {
    node.setBoundVariable(field, variable);
    return true;
  } catch (error) {
    recordFailure(node.name, field, error);
    return false;
  }
}

function safeBindTextStyleVariable(style: TextStyle, field: VariableBindableTextField, variable: Variable) {
  try {
    style.setBoundVariable(field, variable);
  } catch (error) { recordFailure(style.name, field, error); }
}

function safeBindEffectVariable(effect: Effect, field: VariableBindableEffectField, variable: Variable): Effect {
  try {
    return figma.variables.setBoundVariableForEffect(effect, field, variable);
  } catch (error) {
    recordFailure(effect.type, field, error);
    return effect;
  }
}

function warnNoStyleCandidates(labelKey: string) {
  const label = t(labelKey, session.locale);
  const message = t("backend_no_style_candidates", session.locale, { label });
  figma.notify(message);
  postFeedback("warning", message);
}

const STYLE_TARGET_KEYS = {
  label_text_styles: "create_text_styles",
  label_color_styles: "create_color_styles",
  label_effect_styles: "create_effect_styles",
} as const;

function finalizeStyleCreation(
  labelKey: "label_text_styles" | "label_color_styles" | "label_effect_styles",
  created: number,
  reused: number,
  applied: number,
  applyToSelection: boolean,
) {
  figma.ui.postMessage({ type: "creation-summary", target: STYLE_TARGET_KEYS[labelKey], created, reused: 0, updated: reused, applied });
  const label = t(labelKey, session.locale);
  let message: string;
  if (!applyToSelection) {
    message = t("backend_style_created", session.locale, { created, label, reused });
  } else if (labelKey === "label_text_styles") {
    message = t("backend_style_created_text_applied", session.locale, { created, label, reused, applied });
  } else {
    message = t("backend_style_created_layers_applied", session.locale, { created, label, reused, applied });
  }
  figma.notify(message);
  postFeedback("success", message);
}

type StyleLookup = Awaited<ReturnType<typeof getStyleVariableLookup>>;

/** What differs between text, color and effect styles; the creation flow itself is shared. */
type StyleKind<C extends { key: string; name: string }, S extends LocalStyle> = {
  label: "label_text_styles" | "label_color_styles" | "label_effect_styles";
  candidates: () => C[];
  localStyles: () => Promise<S[]>;
  create: () => S;
  /** Runs before a style is created (for example, loading its font). */
  prepare?: (candidate: C) => Promise<void>;
  fill: (style: S, candidate: C, lookup: StyleLookup) => void;
  applyToSelection: (candidates: C[], styles: Map<string, S>) => Promise<number>;
};

async function createStyles<C extends { key: string; name: string }, S extends LocalStyle>(
  kind: StyleKind<C, S>,
  payload: { styles?: Array<{ key: string; name: string }>; applyToSelection: boolean },
) {
  const candidates = selectReviewedCandidates(kind.candidates(), payload.styles);
  const renamedStyles = getRenamedStyleMap(payload.styles);
  if (candidates.length === 0) {
    warnNoStyleCandidates(kind.label);
    return;
  }

  const existingStyles = getLocalStylesByName(await kind.localStyles());
  const createdStyles = new Map<string, S>();
  const variableLookup = await getStyleVariableLookup();
  let created = 0;
  let reused = 0;

  for (const candidate of candidates) {
    await kind.prepare?.(candidate);
    const styleName = renamedStyles.get(candidate.key)?.trim() || candidate.name;
    const result = getOrCreateStyleByName(existingStyles, styleName, kind.create);
    if (result.created) created += 1; else reused += 1;
    kind.fill(result.style, candidate, variableLookup);
    createdStyles.set(candidate.key, result.style);
  }

  const applied = payload.applyToSelection ? await kind.applyToSelection(candidates, createdStyles) : 0;
  finalizeStyleCreation(kind.label, created, reused, applied, payload.applyToSelection);
}

const selectedNodes = () => currentSelection().filter(isAllowedSelectionNode);

const createTextStyles = (payload: CreateTextStylesPayload) => createStyles<TextStyleCandidate, TextStyle>({
  label: "label_text_styles",
  candidates: collectTextStyleCandidates,
  localStyles: () => figma.getLocalTextStylesAsync(),
  create: () => figma.createTextStyle(),
  prepare: (candidate) => loadFont(candidate.signature.fontName),
  fill: (style, candidate, lookup) => { applyTextStyleSignature(style, candidate.signature); bindVariablesToTextStyle(style, candidate, lookup); },
  applyToSelection: applyTextStylesToSelection,
}, payload);

const createColorStyles = (payload: CreateColorStylesPayload) => createStyles<ColorStyleCandidate, PaintStyle>({
  label: "label_color_styles",
  candidates: () => collectColorStyleCandidatesFromNodes(selectedNodes()),
  localStyles: () => figma.getLocalPaintStylesAsync(),
  create: () => figma.createPaintStyle(),
  fill: (style, candidate, lookup) => { style.paints = buildPaintStylePaints(candidate, lookup); },
  applyToSelection: applyColorStylesToSelection,
}, payload);

const createEffectStyles = (payload: CreateEffectStylesPayload) => createStyles<EffectStyleCandidate, EffectStyle>({
  label: "label_effect_styles",
  candidates: () => collectEffectStyleCandidatesFromNodes(selectedNodes()),
  localStyles: () => figma.getLocalEffectStylesAsync(),
  create: () => figma.createEffectStyle(),
  fill: (style, candidate, lookup) => { style.effects = buildEffectStyleEffects(candidate, lookup); },
  applyToSelection: applyEffectStylesToSelection,
}, payload);

function bindVariablesToSelection(items: VariableDraft[], variableMap: Map<string, Variable>): number {
  const nodes = new Map(flattenSelection(currentSelection()).map(entry => [entry.node.id, entry.node]));
  let applied = 0;
  for (const item of items) {
    const variable = variableMap.get(item.id);
    if (!variable) continue;
    for (const binding of item.bindings ?? []) {
      const node = nodes.get(binding.nodeId);
      if (!node) { recordFailure(binding.nodeId, binding.field, "Layer is no longer in the selection."); continue; }
      journalNode(node);
      if ((binding.field === "fills" || binding.field === "strokes") && binding.field in node) {
        const field = binding.field as "fills" | "strokes";
        const currentPaints = (node as SceneNode & { fills: Paint[]; strokes: Paint[] })[field];
        if (!Array.isArray(currentPaints)) { recordFailure(node.name, field, "Paints are mixed or unavailable."); continue; }
        const paints = [...currentPaints]; const index = binding.paintIndex ?? 0;
        const paint = paints[index];
        if (paint?.type !== "SOLID") { recordFailure(node.name, field, "Source paint changed."); continue; }
        try { paints[index] = figma.variables.setBoundVariableForPaint(paint, "color", variable); (node as SceneNode & { fills: Paint[]; strokes: Paint[] })[field] = paints; applied++; }
        catch (error) { recordFailure(node.name, field, error); }
      } else if ((binding.field === "fontSize" || binding.field === "lineHeight") && node.type === "TEXT") {
        if (safeBindTextRange(node, binding.field, variable)) applied++;
      } else if (binding.field === "cornerRadius" && hasUniformCornerRadius(node)) {
        for (const field of ["topLeftRadius", "topRightRadius", "bottomLeftRadius", "bottomRightRadius"] as const) if (safeBind(node, field, variable)) applied++;
      } else if (safeBind(node, binding.field as VariableBindableNodeField, variable)) applied++;
    }
  }
  return applied;
}

function collectTextStyleCandidates(): TextStyleCandidate[] {
  const validSelection = currentSelection().filter(isAllowedSelectionNode);
  return collectTextStyleCandidatesFromNodes(validSelection).candidates;
}


















async function applyTextStylesToSelection(candidates: TextStyleCandidate[], styleMap: Map<string, TextStyle>) {
  let applied = 0;
  const candidateRanges = new Map<string, Array<{ candidate: TextStyleCandidate; start: number; end: number }>>();

  for (const candidate of candidates) {
    for (const range of candidate.ranges) {
      const current = candidateRanges.get(range.nodeId) ?? [];
      current.push({
        candidate,
        start: range.start,
        end: range.end
      });
      candidateRanges.set(range.nodeId, current);
    }
  }

  for (const node of currentSelection().filter(isAllowedSelectionNode)) {
    applied += await applyTextStylesInNode(node, candidateRanges, styleMap);
  }

  return applied;
}

async function applyEffectStylesToSelection(candidates: EffectStyleCandidate[], styleMap: Map<string, EffectStyle>) {
  const candidateByNodeId = new Map<string, EffectStyleCandidate>();
  for (const candidate of candidates) {
    for (const nodeId of candidate.nodeIds) {
      if (!candidateByNodeId.has(nodeId)) {
        candidateByNodeId.set(nodeId, candidate);
      }
    }
  }

  let applied = 0;
  for (const node of currentSelection().filter(isAllowedSelectionNode)) {
    applied += await applyEffectStylesInNode(node, candidateByNodeId, styleMap);
  }
  return applied;
}

async function applyEffectStylesInNode(
  node: SceneNode,
  candidateByNodeId: Map<string, EffectStyleCandidate>,
  styleMap: Map<string, EffectStyle>
): Promise<number> {
  let applied = 0;
  const candidate = candidateByNodeId.get(node.id);
  const style = candidate ? styleMap.get(candidate.key) : null;
  if (style && "effectStyleId" in node && "effects" in node && Array.isArray(node.effects) && node.effects.length > 0) {
    journalNode(node);
    try { await (node as SceneNode & { setEffectStyleIdAsync(id: string): Promise<void> }).setEffectStyleIdAsync(style.id); applied += 1; }
    catch (error) { recordFailure(node.name, "effectStyleId", error); }
  }

  if ("children" in node) {
    for (const child of node.children) {
      applied += await applyEffectStylesInNode(child, candidateByNodeId, styleMap);
    }
  }

  return applied;
}

async function applyColorStylesToSelection(candidates: ColorStyleCandidate[], styleMap: Map<string, PaintStyle>) {
  const candidateByNodeId = new Map<string, ColorStyleCandidate>();
  for (const candidate of candidates) {
    for (const nodeId of candidate.nodeIds) {
      if (!candidateByNodeId.has(nodeId)) {
        candidateByNodeId.set(nodeId, candidate);
      }
    }
  }

  let applied = 0;
  for (const node of currentSelection().filter(isAllowedSelectionNode)) {
    applied += await applyColorStylesInNode(node, candidateByNodeId, styleMap);
  }
  return applied;
}

async function applyColorStylesInNode(
  node: SceneNode,
  candidateByNodeId: Map<string, ColorStyleCandidate>,
  styleMap: Map<string, PaintStyle>
): Promise<number> {
  let applied = 0;

  const candidate = candidateByNodeId.get(node.id);
  const style = candidate ? styleMap.get(candidate.key) : null;
  if (style && "fillStyleId" in node && "fills" in node && Array.isArray(node.fills) && node.fills.length > 0) {
    journalNode(node);
    try { await (node as SceneNode & { setFillStyleIdAsync(id: string): Promise<void> }).setFillStyleIdAsync(style.id); applied += 1; }
    catch (error) { recordFailure(node.name, "fillStyleId", error); }
  }

  if ("children" in node) {
    for (const child of node.children) {
      applied += await applyColorStylesInNode(child, candidateByNodeId, styleMap);
    }
  }

  return applied;
}

async function applyTextStylesInNode(
  node: SceneNode,
  candidateRanges: Map<string, Array<{ candidate: TextStyleCandidate; start: number; end: number }>>,
  styleMap: Map<string, TextStyle>
): Promise<number> {
  let applied = 0;

  if (node.type === "TEXT") {
    const ranges = candidateRanges.get(node.id) ?? [];
    for (const range of ranges) {
      const style = styleMap.get(range.candidate.key);
      if (!style) {
        continue;
      }

      journalNode(node);
      try { await loadFont(style.fontName); await node.setRangeTextStyleIdAsync(range.start, range.end, style.id); applied += 1; }
      catch (error) { recordFailure(node.name, "textStyleId", error); }
    }
  }

  if ("children" in node) {
    for (const child of node.children) {
      applied += await applyTextStylesInNode(child, candidateRanges, styleMap);
    }
  }

  return applied;
}


async function findOrCreateCollection(collectionName: string): Promise<VariableCollection> {
  const existing = (await figma.variables.getLocalVariableCollectionsAsync())
    .find((collection) => collection.name === collectionName);

  if (existing) {
    return existing;
  }

  return figma.variables.createVariableCollection(collectionName);
}

function postFeedback(level: FeedbackPayload["level"], message: string) {
  const payload: FeedbackPayload = {
    type: "action-feedback",
    level,
    message
  };
  figma.ui.postMessage(payload);
}

async function postCollectionsData() {
  const allCollections = await figma.variables.getLocalVariableCollectionsAsync();
  const payload: CollectionsLoadedPayload = {
    type: "collections-loaded",
    collections: allCollections.map((collection) => ({
      name: collection.name,
      modes: collection.modes.map((mode) => mode.name)
    }))
  };
  figma.ui.postMessage(payload);
}

async function loadStartupData() {
  const prefs = await figma.clientStorage.getAsync("ui-prefs");
  session.autoScan = Boolean(prefs && prefs.autoScanSelection);
  figma.ui.postMessage({ type: "prefs-loaded", prefs: prefs ?? {} });
  // Collections populate a destination selector; failures cannot disable scan.
  await postCollectionsData();
}


function serializeTextStyles(candidates: TextStyleCandidate[]) {
  return candidates.map((candidate) => ({
    key: candidate.key,
    name: candidate.name,
    occurrences: candidate.occurrences,
    signature: {
      fontName: {
        family: candidate.signature.fontName.family,
        style: candidate.signature.fontName.style
      },
      fontSize: candidate.signature.fontSize,
      lineHeight:
        candidate.signature.lineHeight.unit === "AUTO"
          ? { unit: "AUTO" }
          : {
              unit: candidate.signature.lineHeight.unit,
              value: candidate.signature.lineHeight.value
            },
      letterSpacing: {
        unit: candidate.signature.letterSpacing.unit,
        value: candidate.signature.letterSpacing.value
      },
      paragraphSpacing: candidate.signature.paragraphSpacing,
      textCase: candidate.signature.textCase,
      textDecoration: candidate.signature.textDecoration
    }
  }));
}

function serializeColorStyles(candidates: ColorStyleCandidate[]) {
  return candidates.map((candidate) => ({
    key: candidate.key,
    name: candidate.name,
    category: candidate.category,
    value: candidate.value,
    occurrences: candidate.occurrences
  }));
}

function serializeEffectStyles(candidates: EffectStyleCandidate[]) {
  return candidates.map((candidate) => ({
    key: candidate.key,
    name: candidate.name,
    category: candidate.category,
    effects: serializeEffects(candidate.effects),
    occurrences: candidate.occurrences
  }));
}




async function getVariablesByCollection(collection: VariableCollection): Promise<Map<string, Variable>> {
  const map = new Map<string, Variable>();
  const variables = await figma.variables.getLocalVariablesAsync();

  for (const variable of variables) {
    if (variable.variableCollectionId !== collection.id) {
      continue;
    }
    if (!isSupportedVariableKind(variable.resolvedType)) {
      continue;
    }
    map.set(buildVariableLookupKey(variable.resolvedType, variable.name), variable);
  }

  return map;
}
