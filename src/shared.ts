export type VariableKind = "COLOR" | "STRING" | "FLOAT";

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function normalizeNumber(value: number): string {
  return String(value).replace(".", "-");
}

export function sanitizeVariableName(input: string): string {
  return input
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\/|\/$/g, "");
}

export function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function hasSome(input: string, terms: string[]): boolean {
  const words = new Set(slugify(input).split("-"));
  return terms.some((term) => words.has(slugify(term)));
}

export function inferRole(context: string): string {
  if (hasSome(context, ["primary", "brand", "main", "accent", "key", "primario", "principal"])) return "primary";
  if (hasSome(context, ["secondary", "support", "alt", "auxiliary", "sub"])) return "secondary";
  if (hasSome(context, ["success", "positive", "approved", "done", "confirm", "complete", "valid", "sucesso", "exito", "aprovado"])) return "success";
  if (hasSome(context, ["warning", "alert", "caution", "attention", "moderate"])) return "warning";
  if (hasSome(context, ["danger", "error", "destructive", "negative", "critical", "fail", "invalid", "remove", "delete", "erro", "perigo", "invalido"])) return "danger";
  if (hasSome(context, ["info", "informational", "notice", "hint", "help", "tip"])) return "info";
  return "neutral";
}

export function inferState(context: string): string {
  if (hasSome(context, ["hover", "hovered", "mouseover"])) return "hover";
  if (hasSome(context, ["active", "pressed", "clicked", "down"])) return "active";
  if (hasSome(context, ["disabled", "inactive", "unavailable", "muted", "desativado", "inativo", "deshabilitado"])) return "disabled";
  if (hasSome(context, ["focus", "focused"])) return "focus";
  if (hasSome(context, ["selected", "checked"])) return "selected";
  if (hasSome(context, ["visited"])) return "visited";
  return "default";
}

export function buildVariableLookupKey(type: VariableKind, name: string): string {
  return `${type}:${sanitizeVariableName(name)}`;
}

const NEUTRAL_CHROMA = 0.14;

/** r, g, b: 0-1 (Figma format). a: 0-1. Returns palette name like "teal/500" or "red/300-a50" — family and shade nest under "/" so Figma groups them into a folder per hue family. */
export function rgbaToPaletteName(r: number, g: number, b: number, a: number, legacy = false): string {
  const r255 = Math.round(r * 255);
  const g255 = Math.round(g * 255);
  const b255 = Math.round(b * 255);
  const rn = r255 / 255, gn = g255 / 255, bn = b255 / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const alphaSuffix = a < 1 ? `-a${Math.round(a * 100)}` : "";

  // Near-neutral tints (e.g. Tailwind #E5E7EB, #FFFFFE) read as gray/white, not as their faint hue.
  // legacy: names created before tinted neutrals were recognised (only exact grays were neutral).
  if (legacy ? max === min : max - min < NEUTRAL_CHROMA) {
    if (l <= 0.05) return `black${alphaSuffix}`;
    if (l >= 0.95) return `white${alphaSuffix}`;
    const shade = Math.max(100, Math.min(900, Math.round((1 - l) * 8) * 100 + 100));
    return `gray/${shade}${alphaSuffix}`;
  }

  const d = max - min;
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;

  const hDeg = Math.round(h * 360);
  const family =
    hDeg < 15  ? "red"    : hDeg < 45  ? "orange" : hDeg < 65  ? "yellow" :
    hDeg < 155 ? "green"  : hDeg < 195 ? "teal"   : hDeg < 255 ? "blue"   :
    hDeg < 285 ? "indigo" : hDeg < 330 ? "purple" : hDeg < 350 ? "pink"   : "red";

  const shade = Math.max(100, Math.min(900, Math.round((1 - l) * 8) * 100 + 100));
  return `${family}/${shade}${alphaSuffix}`;
}

export function ensureUniqueVariableName(
  inputName: string,
  type: VariableKind,
  itemId: string,
  usedKeys: Set<string>,
): string {
  const baseName = sanitizeVariableName(inputName);
  if (!baseName) {
    return "";
  }

  const baseKey = buildVariableLookupKey(type, baseName);
  if (!usedKeys.has(baseKey)) {
    usedKeys.add(baseKey);
    return baseName;
  }

  const suffix = slugify(itemId).slice(0, 24) || "token";
  let candidate = `${baseName}/${suffix}`;
  let counter = 2;

  while (usedKeys.has(buildVariableLookupKey(type, candidate))) {
    candidate = `${baseName}/${suffix}-${counter}`;
    counter += 1;
  }

  usedKeys.add(buildVariableLookupKey(type, candidate));
  return candidate;
}

/** Common type-scale steps; used to report and optionally snap font sizes. */
export const COMMON_FONT_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 96];
/** Common corner radius steps. */
export const COMMON_RADII = [0, 2, 4, 6, 8, 12, 16, 24, 32];

export type SnapMode = "grid" | "exact";

export type GridConfig = {
  enabled: boolean;
  snapMode: SnapMode;
  baseUnit: number;
  customSteps?: number[];
};

const GRID_MULTIPLIERS = [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24, 32];

function gridCap(baseUnit: number): number {
  if (baseUnit <= 4) return 96;
  if (baseUnit <= 8) return 128;
  return baseUnit * 16;
}

/** Derives a spacing scale from either a custom step list or a base-unit multiplier table. */
export function generateGridScale(baseUnit: number, customSteps?: number[]): number[] {
  if (customSteps && customSteps.length > 0) {
    const cleaned = customSteps
      .filter((n) => Number.isFinite(n) && n > 0)
      .map((n) => round(n));
    return [...new Set(cleaned)].sort((a, b) => a - b);
  }

  const cap = gridCap(baseUnit);
  const steps = GRID_MULTIPLIERS
    .map((m) => round(baseUnit * m))
    .filter((n) => n <= cap);
  return [...new Set(steps)].sort((a, b) => a - b);
}

/** Snaps a value to the nearest step in scale; ties resolve to the lower step. Returns value unchanged if scale is empty. */
export function snapToScale(value: number, scale: number[]): number {
  if (scale.length === 0) return value;

  let closest = scale[0];
  let closestDiff = Math.abs(value - closest);
  for (let i = 1; i < scale.length; i++) {
    const diff = Math.abs(value - scale[i]);
    if (diff < closestDiff) {
      closest = scale[i];
      closestDiff = diff;
    }
  }
  return closest;
}

/** Root variable name for a spacing/grid step, e.g. buildGridStepName(16) -> "primitive/spacing/16". */
export function buildGridStepName(step: number): string {
  return `primitive/spacing/${normalizeNumber(round(step))}`;
}

/** Root variable name for a color palette bucket, e.g. buildPaletteRootName("blue/500") -> "primitive/color/blue/500". */
export function buildPaletteRootName(bucket: string): string {
  return `primitive/color/${bucket}`;
}

export type ColorValue = { r: number; g: number; b: number; a: number };

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function toOklab(c: ColorValue): [number, number, number] {
  const r = srgbToLinear(c.r), g = srgbToLinear(c.g), b = srgbToLinear(c.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Perceptual distance in OKLab, scaled x100 (about 1 = barely noticeable). Alpha must match; different alpha returns Infinity. */
export function colorDistance(a: ColorValue, b: ColorValue): number {
  if (Math.abs(a.a - b.a) > 0.0005) return Infinity;
  const [l1, a1, b1] = toOklab(a), [l2, a2, b2] = toOklab(b);
  return 100 * Math.sqrt((l1 - l2) ** 2 + (a1 - a2) ** 2 + (b1 - b2) ** 2);
}

/** Greedy clustering: most frequent colors become representatives; others within tolerance map to the nearest one. Returns id -> representative color. Tolerance <= 0 returns an empty map. */
export function clusterColors(
  entries: Array<{ id: string; value: ColorValue; weight: number }>,
  tolerance: number,
): Map<string, ColorValue> {
  const result = new Map<string, ColorValue>();
  if (!(tolerance > 0)) return result;
  const sorted = [...entries].sort((x, y) => y.weight - x.weight || x.id.localeCompare(y.id));
  const reps: ColorValue[] = [];
  for (const entry of sorted) {
    let best: ColorValue | undefined, bestDistance = Infinity;
    for (const rep of reps) {
      const d = colorDistance(entry.value, rep);
      if (d < bestDistance) { best = rep; bestDistance = d; }
    }
    if (best && bestDistance <= tolerance) result.set(entry.id, best);
    else reps.push(entry.value);
  }
  return result;
}
