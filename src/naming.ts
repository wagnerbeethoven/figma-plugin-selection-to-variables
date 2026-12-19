import { inferRole, inferState, normalizeNumber, rgbaToPaletteName, round, slugify } from "./shared";

export type NamingMode = "primitive" | "semantic";
export type TokenBinding = { nodeId: string; field: string; paintIndex?: number };

export function stableSuffix(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

export function numericPurpose(category: string): string {
  if (category.startsWith("typography/")) return category;
  if (category === "shape/radius") return "radius";
  if (category.startsWith("layout/gap") || category.startsWith("layout/padding")) return "spacing";
  return "size";
}

/**
 * A channel is "precise" when it is not what an 8-bit color rounds to at 3 decimals (the precision the scan keeps).
 * Only precise colors need a hash to stay apart; the old rule compared against the unrounded k/255 and flagged almost every color.
 */
function isPrecise(v: number, legacyHash: boolean): boolean {
  const k = Math.round(v * 255);
  return legacyHash ? Math.abs(k / 255 - v) > 0.000001 : round(k / 255) !== round(v);
}

/**
 * legacy=true reproduces names generated before tinted neutrals were named gray/white; legacyHash=true reproduces names that carried
 * a hash on almost every color. Both exist only so variables created earlier can still be reused.
 */
export function colorPrimitiveName(c: { r: number; g: number; b: number; a: number }, legacy = false, legacyHash = false): string {
  const bucket = rgbaToPaletteName(c.r, c.g, c.b, c.a, legacy);
  const hex = [c.r, c.g, c.b].map(v => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
  const precise = [c.r, c.g, c.b].some(v => isPrecise(v, legacyHash));
  const alpha = c.a === 1 ? "" : "-a" + Math.round(c.a * 1000);
  return "primitive/color/" + bucket + "-" + hex + alpha + (precise ? "-" + stableSuffix(JSON.stringify(c)) : "");
}

/** The same palette bucket without the hex suffix: "primitive/color/blue/300". Several colors can share it, so callers must check for collisions. */
export function colorScaleName(c: { r: number; g: number; b: number; a: number }): string {
  return "primitive/color/" + rgbaToPaletteName(c.r, c.g, c.b, c.a);
}

export function primitiveName(type: string, category: string, value: unknown): string {
  if (type === "COLOR") return colorPrimitiveName(value as Parameters<typeof colorPrimitiveName>[0]);
  if (type === "FLOAT") return `primitive/${numericPurpose(category)}/${normalizeNumber(round(Number(value)))}`;
  return `primitive/content/${slugify(String(value)).slice(0, 24) || "text"}-${stableSuffix(String(value))}`;
}

export function semanticContext(trail: string[]): { component: string; role: string; state: string } {
  let component = "", role = "neutral", state = "default";
  for (const name of [...trail].reverse()) {
    const tokens = slugify(name).split("-");
    if (!component) {
      component = ["button", "botao", "boton", "input", "field", "campo", "card", "modal", "avatar", "icon", "icone", "badge", "chip", "tag"].find(term => tokens.includes(term)) ?? "";
      component = ({ botao: "button", boton: "button", campo: "input", field: "input", icone: "icon" } as Record<string, string>)[component] ?? component;
    }
    if (role === "neutral") role = inferRole(name);
    if (state === "default") state = inferState(name);
  }
  return { component: component || "general", role, state };
}

export function suggestedName(mode: NamingMode, type: string, category: string, value: unknown, trail: string[]): string {
  if (mode === "primitive") return primitiveName(type, category, value);
  const context = semanticContext(trail);
  if (type === "COLOR") return `semantic/color/${category}/${context.state}`;
  if (type === "FLOAT") {
    const purpose = numericPurpose(category), leaf = category.split("/").pop();
    // "typography/font-size" already ends in "font-size": repeating it would read ".../font-size/general/font-size/primary".
    const tail = purpose.split("/").pop() === leaf ? "" : `/${leaf}`;
    return `semantic/${purpose}/${context.component}${tail}${context.role === "neutral" ? "" : "/" + context.role}${context.state === "default" ? "" : "/" + context.state}`;
  }
  return `semantic/content/${context.component}/${slugify(trail[trail.length - 1]).slice(0, 32) || "text"}`;
}

/** A name edited by hand keeps its path when the naming style changes; only the leading "primitive/" or "semantic/" follows the new style. */
export function migrateNamePrefix(name: string, mode: NamingMode): string {
  return name.replace(/^(primitive|semantic)\//, `${mode}/`);
}

type Nameable = { name: string; id: string; type?: string; value?: unknown };

/** What tells two tokens with the same generated name apart: the hex of a color, the number of a size. Strings fall back to a hash. */
function valueSuffix(item: Nameable): string | undefined {
  const value = item.value as { r?: unknown; g?: unknown; b?: unknown; a?: unknown } | number | undefined;
  if (item.type === "FLOAT" && typeof value === "number" && Number.isFinite(value)) return normalizeNumber(round(value));
  if (item.type === "COLOR" && value && typeof value === "object" && [value.r, value.g, value.b].every(v => typeof v === "number")) {
    const hex = [value.r, value.g, value.b].map(v => Math.round(Math.min(1, Math.max(0, v as number)) * 255).toString(16).padStart(2, "0")).join("");
    return hex + (typeof value.a === "number" && value.a < 1 ? "-a" + Math.round(value.a * 100) : "");
  }
  return undefined;
}

/**
 * Tokens that share a generated name get a readable suffix (`default-9ebcb0`, `padding-16`); strings get a hash.
 * Tokens still tied after that are numbered by id, so the result never depends on traversal order, frequency or UI language.
 */
export function disambiguateTokenNames<T extends Nameable>(items: T[]): T[] {
  const count = (list: T[]) => list.reduce((map, item) => map.set(item.name, (map.get(item.name) ?? 0) + 1), new Map<string, number>());
  const first = count(items);
  for (const item of items) if (first.get(item.name)! > 1) item.name += `-${valueSuffix(item) ?? stableSuffix(item.id)}`;
  const second = count(items), seen = new Map<string, number>();
  for (const item of [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    if (second.get(item.name)! <= 1) continue;
    const base = item.name, index = (seen.get(base) ?? 0) + 1;
    seen.set(base, index);
    if (index > 1) item.name = `${base}-${index}`;
  }
  return items;
}
