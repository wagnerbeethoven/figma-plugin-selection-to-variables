/** The usage role of a color token. It decides the semantic name and where the variable can be picked. */
export const COLOR_ROLES = ["text", "background", "surface", "border", "icon", "action"] as const;
export type ColorRole = (typeof COLOR_ROLES)[number];

const TONES = ["primary", "secondary", "success", "warning", "danger", "info"];

/** Categories look like "text", "border/stroke/danger" or "action/button": the first segment is the role. */
export function roleOf(category: string): ColorRole {
  const first = category.split("/")[0] as ColorRole;
  return COLOR_ROLES.includes(first) ? first : "background";
}

/** Same category under another role; a trailing tone (primary, danger, ...) is kept. */
export function withRole(category: string, role: ColorRole): string {
  if (roleOf(category) === role) return category;
  const parts = category.split("/");
  const tone = parts.length > 1 && TONES.includes(parts[parts.length - 1]) ? parts[parts.length - 1] : "";
  return tone ? `${role}/${tone}` : role;
}

/** Moves a generated semantic name to the new category; a name the user wrote is left alone. */
export function renameForCategory(name: string, from: string, to: string): string {
  const prefix = `semantic/color/${from}/`;
  return name.startsWith(prefix) ? `semantic/color/${to}/${name.slice(prefix.length)}` : name;
}
