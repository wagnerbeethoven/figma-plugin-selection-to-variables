import { selectReviewedCandidates } from "../backend/operations";
import { postToUi } from "../backend/post";
import { applyTextStyleSignature, cloneEffects, collectColorStyleCandidatesFromNodes, collectEffectStyleCandidatesFromNodes, collectTextStyleCandidatesFromNodes, isAllowedSelectionNode, type ColorStyleCandidate, type EffectStyleCandidate, type TextStyleCandidate } from "../backend/style-candidates";
import { journalNode } from "../backend/undo-journal";
import { hasEffectOffset, isRgbaValue, isSupportedVariableKind, numberKey, rgbaKey, solidPaintFromRgba, stringKey, type RgbaValue } from "../backend/value-helpers";
import { t } from "../shared/i18n";
import type { CreateColorStylesPayload, CreateEffectStylesPayload, CreateTextStylesPayload } from "../shared/protocol";
import { resolveAliasValue } from "../shared/variable-plan";

import { loadFont, recordFailure, safeBindEffectVariable, safeBindTextStyleVariable } from "./binding";
import { currentSelection, postFeedback, selectedNodes, session } from "./session";

export type StyleVariableLookup = {
  colorByValue: Map<string, Variable>;
  colorByName: Map<string, Variable>;
  floatByValue: Map<string, Variable>;
  floatByPurpose: Map<string, Variable>;
  stringByValue: Map<string, Variable>;
};

export type LocalStyle = TextStyle | PaintStyle | EffectStyle;

export async function getStyleVariableLookup(): Promise<StyleVariableLookup> {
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

export function getRenamedStyleMap(styles?: Array<{ key: string; name: string }>) {
  return new Map((styles ?? []).map((style) => [style.key, style.name]));
}

export function getLocalStylesByName<T extends LocalStyle>(styles: T[]) {
  const map = new Map<string, T>();
  for (const style of styles) {
    map.set(style.name, style);
  }
  return map;
}

export function getOrCreateStyleByName<T extends LocalStyle>(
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

export function bindVariablesToTextStyle(style: TextStyle, candidate: TextStyleCandidate, lookup: StyleVariableLookup) {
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

export function buildPaintStylePaints(candidate: ColorStyleCandidate, lookup: StyleVariableLookup): Paint[] {
  const basePaint = solidPaintFromRgba(candidate.value);
  const colorVariable = lookup.colorByName.get("semantic/" + candidate.name) ?? lookup.colorByName.get("semantic/" + candidate.name + "/default") ?? lookup.colorByValue.get(rgbaKey(candidate.value));
  if (!colorVariable) {
    return [basePaint];
  }

  return [figma.variables.setBoundVariableForPaint(basePaint, "color", colorVariable)];
}

export function buildEffectStyleEffects(candidate: EffectStyleCandidate, lookup: StyleVariableLookup): Effect[] {
  return cloneEffects(candidate.effects).map((effect) => bindVariablesToEffect(effect, lookup));
}

export function bindVariablesToEffect(effect: Effect, lookup: StyleVariableLookup): Effect {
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

export function warnNoStyleCandidates(labelKey: string) {
  const label = t(labelKey, session.locale);
  const message = t("backend_no_style_candidates", session.locale, { label });
  figma.notify(message);
  postFeedback("warning", message);
}

export const STYLE_TARGET_KEYS = {
  label_text_styles: "create_text_styles",
  label_color_styles: "create_color_styles",
  label_effect_styles: "create_effect_styles" } as const;

export function finalizeStyleCreation(
  labelKey: "label_text_styles" | "label_color_styles" | "label_effect_styles",
  created: number,
  reused: number,
  applied: number,
  applyToSelection: boolean,
) {
  postToUi({ type: "creation-summary", target: STYLE_TARGET_KEYS[labelKey], created, reused: 0, updated: reused, applied });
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

export type StyleLookup = Awaited<ReturnType<typeof getStyleVariableLookup>>;

/** What differs between text, color and effect styles; the creation flow itself is shared. */
export type StyleKind<C extends { key: string; name: string }, S extends LocalStyle> = {
  label: "label_text_styles" | "label_color_styles" | "label_effect_styles";
  candidates: () => C[];
  localStyles: () => Promise<S[]>;
  create: () => S;
  /** Runs before a style is created (for example, loading its font). */
  prepare?: (candidate: C) => Promise<void>;
  fill: (style: S, candidate: C, lookup: StyleLookup) => void;
  applyToSelection: (candidates: C[], styles: Map<string, S>) => Promise<number>;
};

export async function createStyles<C extends { key: string; name: string }, S extends LocalStyle>(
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

export const createTextStyles = (payload: CreateTextStylesPayload) => createStyles<TextStyleCandidate, TextStyle>({
  label: "label_text_styles",
  candidates: collectTextStyleCandidates,
  localStyles: () => figma.getLocalTextStylesAsync(),
  create: () => figma.createTextStyle(),
  prepare: (candidate) => loadFont(candidate.signature.fontName),
  fill: (style, candidate, lookup) => { applyTextStyleSignature(style, candidate.signature); bindVariablesToTextStyle(style, candidate, lookup); },
  applyToSelection: applyTextStylesToSelection }, payload);

export const createColorStyles = (payload: CreateColorStylesPayload) => createStyles<ColorStyleCandidate, PaintStyle>({
  label: "label_color_styles",
  candidates: () => collectColorStyleCandidatesFromNodes(selectedNodes()),
  localStyles: () => figma.getLocalPaintStylesAsync(),
  create: () => figma.createPaintStyle(),
  fill: (style, candidate, lookup) => { style.paints = buildPaintStylePaints(candidate, lookup); },
  applyToSelection: applyColorStylesToSelection }, payload);

export const createEffectStyles = (payload: CreateEffectStylesPayload) => createStyles<EffectStyleCandidate, EffectStyle>({
  label: "label_effect_styles",
  candidates: () => collectEffectStyleCandidatesFromNodes(selectedNodes()),
  localStyles: () => figma.getLocalEffectStylesAsync(),
  create: () => figma.createEffectStyle(),
  fill: (style, candidate, lookup) => { style.effects = buildEffectStyleEffects(candidate, lookup); },
  applyToSelection: applyEffectStylesToSelection }, payload);

export function collectTextStyleCandidates(): TextStyleCandidate[] {
  const validSelection = currentSelection().filter(isAllowedSelectionNode);
  return collectTextStyleCandidatesFromNodes(validSelection).candidates;
}

export async function applyTextStylesToSelection(candidates: TextStyleCandidate[], styleMap: Map<string, TextStyle>) {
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

export async function applyEffectStylesToSelection(candidates: EffectStyleCandidate[], styleMap: Map<string, EffectStyle>) {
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

export async function applyEffectStylesInNode(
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

export async function applyColorStylesToSelection(candidates: ColorStyleCandidate[], styleMap: Map<string, PaintStyle>) {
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

export async function applyColorStylesInNode(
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

export async function applyTextStylesInNode(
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
