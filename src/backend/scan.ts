import { collectContrast } from "../backend/contrast-scan";
import { postToUi } from "../backend/post";
import { collectColorItems, collectSizeItems, collectTextItems, flattenSelection, type RawItem } from "../backend/scan-items";
import { collectColorStyleCandidatesFromNodes, collectEffectStyleCandidatesFromNodes, collectTextStyleCandidatesFromNodes, emptyTextStyleDiagnostics, isAllowedSelectionNode, serializeEffects, type ColorStyleCandidate, type EffectStyleCandidate, type TextStyleCandidate, type TextStyleDiagnostics } from "../backend/style-candidates";
import type { ContrastScan } from "../shared/contrast";
import { t } from "../shared/i18n";
import { disambiguateTokenNames } from "../shared/naming";
import type { ScanPayload } from "../shared/protocol";

import { currentSelection, operation, postFeedback, session } from "./session";

/** Above this many layers a page scan asks for confirmation, because scanning runs on the plugin's main thread. */
export const PAGE_SCAN_WARN_NODES = 3000;

export function countLayers(nodes: readonly SceneNode[]): number {
  let total = 0;
  const stack: SceneNode[] = [...nodes];
  while (stack.length) {
    const node = stack.pop()!;
    total++;
    if ("children" in node) for (const child of node.children) stack.push(child);
  }
  return total;
}

export function postScanResult(silent = false) {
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
  postToUi(response);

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

export function scanSelection(silent = false): {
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

export function serializeTextStyles(candidates: TextStyleCandidate[]) {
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

export function serializeColorStyles(candidates: ColorStyleCandidate[]) {
  return candidates.map((candidate) => ({
    key: candidate.key,
    name: candidate.name,
    category: candidate.category,
    value: candidate.value,
    occurrences: candidate.occurrences
  }));
}

export function serializeEffectStyles(candidates: EffectStyleCandidate[]) {
  return candidates.map((candidate) => ({
    key: candidate.key,
    name: candidate.name,
    category: candidate.category,
    effects: serializeEffects(candidate.effects),
    occurrences: candidate.occurrences
  }));
}
