import { numericPurpose } from "./naming";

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

/** "semantic/color/action/button" becomes "var(--semantic-color-action-button)". */
export function webCodeSyntax(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `var(--${slug})`;
}

export type VariableMetaTarget = {
  name: string;
  scopes?: VariableScope[];
  hiddenFromPublishing?: boolean;
  setVariableCodeSyntax?: (platform: "WEB" | "ANDROID" | "iOS", value: string) => void;
};

/**
 * Metadata for a variable this plugin has just created: where it can be picked, its CSS name, and whether
 * library consumers see it. Never applied to variables that already existed, so manual edits survive.
 * A failure here must not stop creation, so every step is isolated.
 */
export function applyNewVariableMeta(variable: VariableMetaTarget, options: { type: string; category?: string; primitive?: boolean }) {
  try { if (!options.primitive) variable.scopes = scopesFor(options.type, options.category); } catch { /* older files or runtimes */ }
  try { if (options.primitive) variable.hiddenFromPublishing = true; } catch { /* ignore */ }
  try { if (typeof variable.setVariableCodeSyntax === "function") variable.setVariableCodeSyntax("WEB", webCodeSyntax(variable.name)); } catch { /* ignore */ }
}
