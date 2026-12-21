import { postToUi } from "../backend/post";
import { flattenSelection } from "../backend/scan-items";
import { ensureMode } from "../backend/second-mode";
import { journalNode } from "../backend/undo-journal";
import { hasUniformCornerRadius } from "../backend/value-helpers";
import { t } from "../shared/i18n";
import { PlanError, formatPlanError } from "../shared/plan-errors";
import type { CollectionsLoadedPayload, CreatePayload, VariableDraft } from "../shared/protocol";
import { applyNewVariableMeta } from "../shared/variable-meta";
import { buildVariablePlan, resolveAliasValue, type VariableSnapshot } from "../shared/variable-plan";

import { recordFailure, safeBind, safeBindTextRange } from "./binding";
import { currentSelection, postFeedback, session } from "./session";

export async function getOrCreatePrimitivesCollection(): Promise<{ collection: VariableCollection; modeId: string }> {
  const collection = await findOrCreateCollection("Primitives");
  const modeId = ensureMode(collection, "Value");
  return { collection, modeId };
}

export async function prepareVariablePlan(payload: CreatePayload) {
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
    library = [...resolved.filter(v => !v.primitive), ...resolved.filter(v => v.primitive)].map(({ primitive: _primitive, ...rest }) => rest);
  }
  const plan = buildVariablePlan(payload.items, payload, snapshot(target?.id, modeId), snapshot(primitives?.id, rootMode), library);
  return { plan, collectionName, modeName, allVars };
}

export async function previewVariables(payload: CreatePayload & { requestId?: number }) {
  const requestId = payload.requestId;
  try {
    const { plan } = await prepareVariablePlan(payload);
    postToUi({ type: "creation-preview", entries: plan.map(entry => ({ name: entry.name, action: entry.action, primitive: entry.rootName, linked: entry.linkedName, matchedFrom: entry.matchedFrom })), requestId });
  } catch (error) {
    postToUi({ type: "creation-preview", error: formatPlanError(error, session.locale), errorDetail: error instanceof PlanError ? error.detail() : undefined, requestId });
  } finally {
    if (typeof requestId === "number") postToUi({ type: "operation-complete", requestId, failures: [] });
  }
}

/** Where a token was seen, for the description of the variable created from it: up to three source layers and the number of uses. */
export function describeSources(item: { sources?: string[]; occurrences?: number }): string | undefined {
  const sources = (item.sources ?? []).filter(Boolean);
  if (!sources.length) return undefined;
  const shown = sources.slice(0, 3).map(source => source.split(" > ").slice(-2).join(" > ")).join("; ") + (sources.length > 3 ? "…" : "");
  return t("variable_desc_used", session.locale, { sources: shown, count: item.occurrences ?? sources.length });
}

/** Complete preflight before creating collections, modes or variables. */
export async function createVariables(payload: CreatePayload) {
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
  postToUi({ type: "creation-summary", target: "create_variables", created, reused, updated, linked, applied: bound, primitivesCreated: primitiveStats.primitivesCreated });
  await postCollectionsData();
}

export function bindVariablesToSelection(items: VariableDraft[], variableMap: Map<string, Variable>): number {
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

export async function findOrCreateCollection(collectionName: string): Promise<VariableCollection> {
  const existing = (await figma.variables.getLocalVariableCollectionsAsync())
    .find((collection) => collection.name === collectionName);

  if (existing) {
    return existing;
  }

  return figma.variables.createVariableCollection(collectionName);
}

export async function postCollectionsData() {
  const allCollections = await figma.variables.getLocalVariableCollectionsAsync();
  const payload: CollectionsLoadedPayload = {
    type: "collections-loaded",
    collections: allCollections.map((collection) => ({
      name: collection.name,
      modes: collection.modes.map((mode) => mode.name)
    }))
  };
  postToUi(payload);
}
