import { primitiveName, colorPrimitiveName, colorScaleName, numericPurpose, type NamingMode } from "./naming";
import type { RoleVotes } from "./color-role";
import { PlanError } from "./plan-errors";
import { sanitizeVariableName, buildGridStepName, clusterColors, colorDistance, COMMON_FONT_SIZES, COMMON_RADII, generateGridScale, round, snapToScale, type ColorValue, type GridConfig, type VariableKind } from "./shared";

export type PlannedItem = { id: string; name: string; type: VariableKind; value: unknown; include: boolean; category?: string; primitiveName?: string; occurrences?: number; sources?: string[]; roleVotes?: RoleVotes; roleEdited?: boolean };
export type VariableSnapshot = { id: string; name: string; type: string; value: unknown };
export type PrimitiveStyle = "value" | "scale";
export type PlanOptions = { primitiveStyle?: PrimitiveStyle; namingMode?: NamingMode; colorAliasEnabled?: boolean; colorTolerance?: number; scaleSnap?: boolean; matchExisting?: boolean; gridConfig?: GridConfig };
export type PlanEntry = { item: PlannedItem; name: string; matchedFrom?: string; value: unknown; rootName?: string; action: "create" | "reuse" | "update" | "link"; linkedId?: string; linkedName?: string };

export function equalValues(a: unknown, b: unknown): boolean {
  if (a && b && typeof a === "object" && typeof b === "object") {
    const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
    const keys = Object.keys(left).sort();
    return keys.length === Object.keys(right).length && keys.every(key => equalValues(left[key], right[key]));
  }
  // Figma stores floats in single precision, so a value read back differs slightly from the 3-decimal value we wrote.
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 1e-4;
  return a === b;
}

function validateValue(item: PlannedItem) {
  if (item.type === "FLOAT" && typeof item.value === "number" && Number.isFinite(item.value)) return;
  if (item.type === "STRING" && typeof item.value === "string") return;
  if (item.type === "COLOR" && item.value && typeof item.value === "object" && ["r", "g", "b", "a"].every(key => {
    const value = (item.value as Record<string, unknown>)[key]; return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
  })) return;
  throw new PlanError("invalid_value", { type: item.type, name: item.name });
}

/** Pure preflight shared by preview and execution. Never mutates the Figma file. */
/** Earlier names for an untouched generated color name (older palette buckets, hash on almost every color), when they differ from the current one. */
function legacyColorNames(item: { name: string; value: unknown }): string[] {
  const value = item.value as ColorValue;
  if (!value || typeof value.r !== "number") return [];
  const current = colorPrimitiveName(value);
  if (sanitizeVariableName(item.name) !== current) return [];
  return [...new Set([colorPrimitiveName(value, true), colorPrimitiveName(value, false, true), colorPrimitiveName(value, true, true)])].filter(name => name !== current);
}

function findExistingMatch(item: PlannedItem, value: unknown, library: VariableSnapshot[], tolerance: number): VariableSnapshot | undefined {
  return library.find(candidate => {
    if (candidate.type !== item.type) return false;
    if (item.type === "COLOR") {
      const a = candidate.value as { r?: number; g?: number; b?: number; a?: number } | undefined;
      if (!a || typeof a.r !== "number" || typeof a.g !== "number" || typeof a.b !== "number") return false;
      return colorDistance({ r: a.r, g: a.g, b: a.b, a: a.a ?? 1 }, value as ColorValue) <= Math.max(tolerance, 0.05);
    }
    return equalValues(candidate.value, value);
  });
}

/**
 * Compares semantic names by role and path: a trailing disambiguation suffix ("-16", "-9ebcb0", "-2", or an older "-k3j9x" hash)
 * and a trailing "default" state are ignored. Words are only stripped when they look like a number, a hex color or a hash with a digit.
 */
export function roleKey(name: string): string {
  const parts = name.toLowerCase().split("/");
  let last = parts.pop() ?? "";
  last = last.replace(/-(?:\d+(?:-\d+)*|[0-9a-f]{6}(?:-a\d+)?|(?=[a-z]*\d)[a-z0-9]{3,7})$/, "");
  if (last !== "default" || !parts.length) parts.push(last);
  return parts.join("/");
}

/** library: variables from the whole file with their resolved value, used only when options.matchExisting is set. */
export function buildVariablePlan(items: PlannedItem[], options: PlanOptions, target: VariableSnapshot[], roots: VariableSnapshot[], library: VariableSnapshot[] = []): PlanEntry[] {
  const names = new Set<string>(), plannedRoots = new Map<string, { type: string; value: unknown }>();
  const byName = new Map(target.map(v => [v.name, v]));
  const rootsByName = new Map(roots.map(v => [v.name, v]));
  const included = items.filter(item => item.include);
  included.forEach(validateValue);
  const merged = clusterColors(
    included.filter(item => item.type === "COLOR").map(item => ({ id: item.id, value: item.value as ColorValue, weight: item.occurrences ?? 1 })),
    options.colorTolerance ?? 0,
  );
  // Scale style ("blue/300") is used only while exactly one value claims a name; otherwise the hex name keeps values apart.
  const scale = options.primitiveStyle === "scale";
  const colorValue = (item: PlannedItem) => (merged.get(item.id) ?? item.value) as ColorValue;
  const claims = new Map<string, Set<string>>();
  if (scale) for (const item of included) {
    if (item.type !== "COLOR") continue;
    const value = colorValue(item), key = colorScaleName(value);
    (claims.get(key) ?? claims.set(key, new Set()).get(key)!).add(JSON.stringify([value.r, value.g, value.b, value.a]));
  }
  const scaleOrValueName = (value: ColorValue) => {
    const clean = colorScaleName(value), taken = rootsByName.get(clean);
    const free = !taken || equalValues(taken.value, value);
    return free && (claims.get(clean)?.size ?? 0) <= 1 ? clean : colorPrimitiveName(value);
  };
  // Semantic names carry a role path. When no variable has the exact name, adopt the one existing variable with the same role path, but only if the match is unambiguous on both sides.
  const adopted = new Map<string, string>();
  if (options.namingMode === "semantic") {
    const exact = new Set(included.map(item => sanitizeVariableName(item.name)).filter(name => byName.has(name)));
    const existingByKey = new Map<string, VariableSnapshot[]>();
    for (const variable of target) if (!exact.has(variable.name)) (existingByKey.get(roleKey(variable.name)) ?? existingByKey.set(roleKey(variable.name), []).get(roleKey(variable.name))!).push(variable);
    const plannedByKey = new Map<string, PlannedItem[]>();
    for (const item of included) {
      const name = sanitizeVariableName(item.name);
      if (!byName.has(name)) (plannedByKey.get(roleKey(name)) ?? plannedByKey.set(roleKey(name), []).get(roleKey(name))!).push(item);
    }
    for (const [key, items] of plannedByKey) {
      const candidates = (existingByKey.get(key) ?? []).filter(candidate => items.every(item => candidate.type === item.type));
      if (items.length === 1 && candidates.length === 1) adopted.set(items[0].id, candidates[0].name);
    }
  }
  return included.map(item => {
    let name = sanitizeVariableName(item.name);
    const matchedFrom = adopted.has(item.id) ? name : undefined;
    if (matchedFrom) name = adopted.get(item.id)!;
    // A color variable still carrying its generated hex name takes the scale name; edited names are left alone.
    if (scale && item.type === "COLOR" && item.name === colorPrimitiveName(item.value as ColorValue)) name = sanitizeVariableName(scaleOrValueName(colorValue(item)));
    const legacyName = item.type === "COLOR" && !byName.has(name) ? legacyColorNames(item).find(candidate => byName.has(candidate)) : undefined;
    if (legacyName) name = legacyName;
    if (!name || name.split("/").some(part => !part.trim())) throw new PlanError("empty_name");
    if (names.has(name)) throw new PlanError("duplicate_name", { name });
    names.add(name);
    let value = item.value, rootName = item.primitiveName;
    const mergedColor = merged.get(item.id);
    if (mergedColor) { value = mergedColor; rootName = primitiveName("COLOR", item.category ?? "", mergedColor); }
    const snap = item.type === "FLOAT" && numericPurpose(item.category ?? "") === "spacing" && options.gridConfig?.enabled;
    if (snap) {
      const cfg = options.gridConfig!;
      if (!Number.isFinite(cfg.baseUnit) || cfg.baseUnit <= 0) throw new PlanError("invalid_grid");
      value = cfg.snapMode === "exact" ? round(Number(value)) : snapToScale(Number(value), generateGridScale(cfg.baseUnit, cfg.customSteps));
      rootName = buildGridStepName(Number(value));
    }
    const purpose = numericPurpose(item.category ?? "");
    const scaleSnap = item.type === "FLOAT" && options.scaleSnap && (purpose === "typography/font-size" || purpose === "radius");
    if (scaleSnap) {
      value = snapToScale(Number(value), purpose === "radius" ? COMMON_RADII : COMMON_FONT_SIZES);
      rootName = primitiveName("FLOAT", item.category ?? "", value);
    }
    if (scale && item.type === "COLOR") rootName = scaleOrValueName(value as ColorValue);
    const aliases = options.namingMode === "semantic" || (item.type === "COLOR" && (options.colorAliasEnabled || (options.colorTolerance ?? 0) > 0)) || snap || scaleSnap;
    rootName = aliases ? sanitizeVariableName(rootName ?? primitiveName(item.type, item.category ?? "size", value)) : undefined;
    if (rootName && item.type === "COLOR" && !scale) {
      const legacyRoot = rootsByName.has(rootName) ? undefined : legacyColorNames({ ...item, name: rootName, value }).find(candidate => rootsByName.has(candidate));
      if (legacyRoot) rootName = legacyRoot;
    }
    if (rootName === name) rootName = undefined;
    if (rootName) {
      const root = rootsByName.get(rootName) ?? plannedRoots.get(rootName);
      if (root && (root.type !== item.type || !equalValues(root.value, value))) throw new PlanError("root_conflict", { name: rootName });
      plannedRoots.set(rootName, { type: item.type, value });
    }
    const existing = byName.get(name);
    if (options.matchExisting && !existing && item.type !== "STRING") {
      const match = findExistingMatch(item, value, library.filter(v => !byName.has(v.name) || byName.get(v.name)!.id !== v.id), options.colorTolerance ?? 0);
      if (match) return { item, name, value, action: "link" as const, linkedId: match.id, linkedName: match.name };
    }
    if (existing && existing.type !== item.type) throw new PlanError("type_conflict", { name });
    const root = rootName ? rootsByName.get(rootName) : undefined;
    const desired = rootName ? { type: "VARIABLE_ALIAS", id: root?.id ?? `new:${rootName}` } : value;
    return { item, name, matchedFrom, value, rootName, action: !existing ? "create" : equalValues(existing.value, desired) ? "reuse" : "update" };
  });
}

export function resolveAliasValue<T extends { id: string; valuesByMode: Record<string, unknown> }>(variable: T, variables: Map<string, T>, modeFor: (variable: T) => string | undefined): unknown {
  const seen = new Set<string>();
  let current: T | undefined = variable;
  while (current) {
    if (seen.has(current.id)) throw new PlanError("alias_cycle", { id: variable.id });
    seen.add(current.id);
    const mode = modeFor(current); if (!mode) return undefined;
    const value = current.valuesByMode[mode];
    if (!value || typeof value !== "object" || (value as {type?:string}).type !== "VARIABLE_ALIAS") return value;
    current = variables.get((value as {id:string}).id);
  }
  return undefined;
}
