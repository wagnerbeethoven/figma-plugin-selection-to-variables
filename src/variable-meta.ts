import { numericPurpose } from "./naming";
import { slugify } from "./shared";
import { roleOf, type RoleVotes } from "./color-role";

/** Where a variable may be picked in Figma. Kept out of code.ts so it can be tested without the Figma API. */
export function scopesFor(type: string, category = ""): VariableScope[] {
  if (type === "STRING") return ["TEXT_CONTENT"];
  if (type === "COLOR") {
    if (category === "text" || category.startsWith("text/")) return ["TEXT_FILL"];
    if (category.startsWith("border/")) return ["STROKE_COLOR"];
    if (category === "icon" || category.startsWith("icon/")) return ["SHAPE_FILL", "STROKE_COLOR"];
    if (/^(background|surface|action)(\/|$)/.test(category)) return ["FRAME_FILL", "SHAPE_FILL"];
    return ["ALL_FILLS", "STROKE_COLOR"];
  }
  if (type === "FLOAT") {
    switch (numericPurpose(category)) {
      case "spacing": return ["GAP"];
      case "radius": return ["CORNER_RADIUS"];
      case "typography/font-size": return ["FONT_SIZE"];
      case "typography/line-height": return ["LINE_HEIGHT"];
      case "typography/letter-spacing": return ["LETTER_SPACING"];
      case "size": return ["WIDTH_HEIGHT"];
      default: return ["ALL_SCOPES"];
    }
  }
  return ["ALL_SCOPES"];
}

/**
 * Scopes for a created variable. A color is usually used in more than one way, so besides the role in its category it also
 * covers every role that at least a tenth of its uses point to. A role the user chose by hand is used alone.
 */
export function scopesForItem(item: { type: string; category?: string; roleVotes?: RoleVotes; roleEdited?: boolean }): VariableScope[] {
  if (item.type !== "COLOR" || item.roleEdited || !item.roleVotes) return scopesFor(item.type, item.category);
  const total = Object.values(item.roleVotes).reduce((sum, n) => sum + (n ?? 0), 0);
  const roles = new Set<string>([roleOf(item.category ?? "")]);
  for (const [role, n] of Object.entries(item.roleVotes)) if (total && (n ?? 0) / total >= 0.1) roles.add(role);
  if (roles.size === 1) return scopesFor("COLOR", item.category);
  return [...new Set([...roles].flatMap(role => scopesFor("COLOR", role)))];
}

/** "semantic/color/action/button" becomes "var(--semantic-color-action-button)". */
export function webCodeSyntax(name: string): string {
  return `var(--${name.split("/").map(slugify).filter(Boolean).join("-")})`;
}

export type VariableMetaTarget = {
  name: string;
  description?: string;
  scopes?: VariableScope[];
  hiddenFromPublishing?: boolean;
  setVariableCodeSyntax?: (platform: "WEB" | "ANDROID" | "iOS", value: string) => void;
};

/**
 * Metadata for a variable this plugin has just created: where it can be picked, its CSS name, and whether
 * library consumers see it. Never applied to variables that already existed, so manual edits survive.
 * A failure here must not stop creation, so every step is isolated.
 */
export function applyNewVariableMeta(variable: VariableMetaTarget, options: { type: string; category?: string; roleVotes?: RoleVotes; roleEdited?: boolean; primitive?: boolean; description?: string }) {
  try { if (!options.primitive) variable.scopes = scopesForItem(options); } catch { /* older files or runtimes */ }
  try { if (options.primitive) variable.hiddenFromPublishing = true; } catch { /* ignore */ }
  try { if (options.description) variable.description = options.description.slice(0, 300); } catch { /* ignore */ }
  try { if (typeof variable.setVariableCodeSyntax === "function") variable.setVariableCodeSyntax("WEB", webCodeSyntax(variable.name)); } catch { /* ignore */ }
}
