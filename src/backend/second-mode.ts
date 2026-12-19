import { asLoose, boundVariableId } from "./node-access";
import type { NodeEntry } from "./scan-items";
import { colorPrimitiveName, colorScaleName } from "../shared/naming";
import { normalizeNumber, round } from "../shared/shared";
import { applyNewVariableMeta } from "../shared/variable-meta";
/** Second mode (for example Dark): copies values from matching frames into the variables bound on the base frames. */
type ModeValue = RGB | number;
export type ModeResult = { updated: number; conflicts: number; skipped: number; variables: number; primitivesCreated?: number; error?: string };

/** Pairs the stored base frames with the current selection (same order, same layer type and name) and writes the second frame's values into one mode of the variables bound on the base layers. */
export async function applyModeValues(input: { baseIds: string[]; darkRoots: SceneNode[]; modeName: string; flatten: (roots: readonly SceneNode[]) => NodeEntry[] }): Promise<ModeResult> {
  const { baseIds, darkRoots, modeName, flatten } = input;
  const out = { updated: 0, conflicts: 0, skipped: 0, variables: 0, primitivesCreated: 0 };
  if (!baseIds.length) return { ...out, error: "mode_error_no_base" };
  if (!darkRoots.length) return { ...out, error: "mode_error_no_selection" };
  const baseRoots = (await Promise.all(baseIds.map(id => figma.getNodeByIdAsync(id)))).filter((n): n is SceneNode => !!n && "children" in n);
  if (baseRoots.length !== darkRoots.length) return { ...out, error: "mode_error_count_mismatch" };

  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  const seen = new Map<string, string>(); // `${variableId}` -> serialized value already written
  const touched = new Set<string>();
  const scalarFields = ["cornerRadius", "itemSpacing", "counterAxisSpacing", "paddingLeft", "paddingRight", "paddingTop", "paddingBottom", "strokeWeight"];

  let allVariables: Variable[] | undefined;
  const closeEnough = (a: unknown, b: unknown) => {
    if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 1e-4;
    const x = a as RGB & { a?: number }, y = b as RGB & { a?: number };
    return !!x && !!y && ["r", "g", "b"].every(k => Math.abs((x as never)[k] - (y as never)[k]) < 1e-3) && Math.abs((x.a ?? 1) - (y.a ?? 1)) < 1e-3;
  };

  /** When the variable aliases a primitive in the base mode, the second mode should alias a primitive too, not hold a raw value. */
  const primitiveFor = async (variable: Variable, value: ModeValue): Promise<Variable | undefined> => {
    try {
      let root: Variable | null = null;
      for (const stored of Object.values(variable.valuesByMode)) {
        const alias = stored as { type?: string; id?: string } | undefined;
        if (alias?.type !== "VARIABLE_ALIAS" || !alias.id) continue;
        const candidate = await figma.variables.getVariableByIdAsync(alias.id);
        if (candidate && collections.find(c => c.id === candidate.variableCollectionId)?.name === "Primitives") { root = candidate; break; }
      }
      if (!root) return undefined;
      const primitives = collections.find(c => c.id === root!.variableCollectionId)!;
      const primitiveMode = primitives.modes.find(mode => mode.name === "Value")?.modeId ?? primitives.modes[0].modeId;
      if (closeEnough(root.valuesByMode[primitiveMode], value)) return root;
      allVariables ??= await figma.variables.getLocalVariablesAsync();
      let name: string;
      if (typeof value === "number") name = root.name.slice(0, root.name.lastIndexOf("/") + 1) + normalizeNumber(round(value));
      else {
        const rgba = { r: value.r, g: value.g, b: value.b, a: (value as RGB & { a?: number }).a ?? 1 };
        // Follow the naming style already used in this file: a root without a hex suffix means "by scale".
        const byScale = /^primitive\/color\/[a-z]+\/\d+(-a\d+)?$|^primitive\/color\/(black|white)(-a\d+)?$/.test(root.name);
        name = byScale ? colorScaleName(rgba) : colorPrimitiveName(rgba);
        const clash = byScale && allVariables.find(v => v.variableCollectionId === primitives.id && v.name === name);
        if (clash && !closeEnough(clash.valuesByMode[primitiveMode], rgba)) name = colorPrimitiveName(rgba);
      }
      // A primitive created under an earlier naming rule (hash on almost every color) is reused instead of duplicated.
      const earlier = typeof value === "number" ? [] : [colorPrimitiveName({ r: value.r, g: value.g, b: value.b, a: (value as RGB & { a?: number }).a ?? 1 }, true), colorPrimitiveName({ r: value.r, g: value.g, b: value.b, a: (value as RGB & { a?: number }).a ?? 1 }, false, true)];
      const names = [name, ...earlier];
      let target = allVariables.find(v => v.variableCollectionId === primitives.id && names.includes(v.name));
      if (!target) {
        target = figma.variables.createVariable(name, primitives, root.resolvedType);
        target.setValueForMode(primitiveMode, typeof value === "number" ? value : { ...value, a: (value as RGB & { a?: number }).a ?? 1 });
        applyNewVariableMeta(target, { type: root.resolvedType, primitive: true });
        allVariables.push(target);
        out.primitivesCreated++;
      }
      return target;
    } catch { return undefined; }
  };

  const write = async (variableId: string | undefined, value: ModeValue | undefined) => {
    if (!variableId || value === undefined) { out.skipped++; return; }
    const variable = await figma.variables.getVariableByIdAsync(variableId);
    if (!variable) { out.skipped++; return; }
    const collection = collections.find(c => c.id === variable.variableCollectionId);
    if (!collection) { out.skipped++; return; }
    const key = JSON.stringify(value);
    const previous = seen.get(variable.id);
    if (previous !== undefined) { if (previous !== key) out.conflicts++; return; }
    seen.set(variable.id, key);
    const modeId = ensureMode(collection, modeName);
    const primitive = await primitiveFor(variable, value);
    if (primitive) variable.setValueForMode(modeId, { type: "VARIABLE_ALIAS", id: primitive.id });
    else variable.setValueForMode(modeId, typeof value === "number" ? value : { ...value, a: (value as RGB & { a?: number }).a ?? 1 });
    touched.add(variable.id); out.updated++;
  };

  for (let r = 0; r < baseRoots.length; r++) {
    // Pair by layer path (names from the frame down) plus the n-th layer with that path, so added or removed layers elsewhere do not shift every later pair.
    const pathKeys = (entries: NodeEntry[]) => {
      const seenPaths = new Map<string, number>(), keyed = new Map<string, SceneNode>();
      for (const entry of entries) {
        const path = entry.trail.slice(1).join("/") + "|" + entry.node.type;
        const n = seenPaths.get(path) ?? 0; seenPaths.set(path, n + 1);
        keyed.set(path + "#" + n, entry.node);
      }
      return keyed;
    };
    const baseByKey = pathKeys(flatten([baseRoots[r]])), darkByKey = pathKeys(flatten([darkRoots[r]]));
    for (const [key, b] of baseByKey) {
      const d = darkByKey.get(key);
      if (!d) { out.skipped++; continue; }
      for (const field of ["fills", "strokes"] as const) {
        const bp = asLoose(b)[field], dp = asLoose(d)[field];
        if (!Array.isArray(bp) || !Array.isArray(dp)) continue;
        for (let p = 0; p < bp.length; p++) {
          const bound = (bp[p] as { boundVariables?: { color?: { id?: string } } }).boundVariables?.color?.id;
          const paint = dp[p] as SolidPaint | undefined;
          if (bound && paint?.type === "SOLID") await write(bound, { ...paint.color, a: paint.opacity ?? 1 } as RGB);
        }
      }
      for (const field of scalarFields) {
        const id = boundVariableId(b, field), value = asLoose(d)[field];
        if (id && typeof value === "number") await write(id, value);
      }
    }
  }
  out.variables = touched.size;
  return out;
}

export function ensureMode(collection: VariableCollection, modeName: string): string {
  const existingMode = collection.modes.find((mode) => mode.name === modeName);
  if (existingMode) {
    return existingMode.modeId;
  }

  if (collection.modes.length === 1 && collection.modes[0].name === "Mode 1") {
    collection.renameMode(collection.modes[0].modeId, modeName);
    return collection.modes[0].modeId;
  }

  return collection.addMode(modeName);
}

