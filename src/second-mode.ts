/** Second mode (for example Dark): copies values from matching frames into the variables bound on the base frames. */
type ModeValue = RGB | number;
export type NodeEntry = { node: SceneNode; trail: string[] };
export type ModeResult = { updated: number; conflicts: number; skipped: number; variables: number; error?: string };

/** Pairs the stored base frames with the current selection (same order, same layer type and name) and writes the second frame's values into one mode of the variables bound on the base layers. */
export async function applyModeValues(input: { baseIds: string[]; darkRoots: SceneNode[]; modeName: string; flatten: (roots: readonly SceneNode[]) => NodeEntry[] }): Promise<ModeResult> {
  const { baseIds, darkRoots, modeName, flatten } = input;
  const out = { updated: 0, conflicts: 0, skipped: 0, variables: 0 };
  if (!baseIds.length) return { ...out, error: "mode_error_no_base" };
  if (!darkRoots.length) return { ...out, error: "mode_error_no_selection" };
  const baseRoots = (await Promise.all(baseIds.map(id => figma.getNodeByIdAsync(id)))).filter((n): n is SceneNode => !!n && "children" in n);
  if (baseRoots.length !== darkRoots.length) return { ...out, error: "mode_error_count_mismatch" };

  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  const seen = new Map<string, string>(); // `${variableId}` -> serialized value already written
  const touched = new Set<string>();
  const scalarFields = ["cornerRadius", "itemSpacing", "counterAxisSpacing", "paddingLeft", "paddingRight", "paddingTop", "paddingBottom", "strokeWeight"];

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
    variable.setValueForMode(modeId, typeof value === "number" ? value : { ...value, a: (value as RGB & { a?: number }).a ?? 1 });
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
        const bp = (b as unknown as Record<string, unknown>)[field], dp = (d as unknown as Record<string, unknown>)[field];
        if (!Array.isArray(bp) || !Array.isArray(dp)) continue;
        for (let p = 0; p < bp.length; p++) {
          const bound = (bp[p] as { boundVariables?: { color?: { id?: string } } }).boundVariables?.color?.id;
          const paint = dp[p] as SolidPaint | undefined;
          if (bound && paint?.type === "SOLID") await write(bound, { ...paint.color, a: paint.opacity ?? 1 } as RGB);
        }
      }
      const bv = (b as unknown as { boundVariables?: Record<string, { id?: string } | Array<{ id?: string }>> }).boundVariables ?? {};
      for (const field of scalarFields) {
        const entry = Array.isArray(bv[field]) ? (bv[field] as Array<{ id?: string }>)[0] : (bv[field] as { id?: string } | undefined);
        const value = (d as unknown as Record<string, unknown>)[field];
        if (entry?.id && typeof value === "number") await write(entry.id, value);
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

