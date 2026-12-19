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

/** Stable across traversal order, frequency changes and UI language. */
export function disambiguateTokenNames<T extends { name: string; id: string }>(items: T[]): T[] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.name, (counts.get(item.name) ?? 0) + 1);
  for (const item of items) if (counts.get(item.name)! > 1) item.name += `-${stableSuffix(item.id)}`;
  return items;
}
