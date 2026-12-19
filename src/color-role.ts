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

/** What the scan knows about a layer that carries a color. Plain data, so the rules can be tested without Figma. */
export type NodeShape = { type: string; field: "fills" | "strokes"; width: number; height: number; childCount: number; hasTextChild: boolean; isRoot: boolean };

const VECTOR_TYPES = ["VECTOR", "BOOLEAN_OPERATION", "STAR", "POLYGON", "LINE"];
const LARGE_AREA = 160_000; // 400 x 400
const ICON_SIZE = 32;
const CONTROL_HEIGHT = 72;

/** The role this one use of a color points to. A guess from geometry and structure, not from names. */
export function roleFromShape(shape: NodeShape): ColorRole {
  if (shape.field === "strokes") return "border";
  if (shape.type === "TEXT") return "text";
  const small = Math.max(shape.width, shape.height) <= ICON_SIZE;
  if (VECTOR_TYPES.includes(shape.type) || (small && shape.childCount === 0)) return "icon";
  if (shape.isRoot || shape.width * shape.height >= LARGE_AREA) return "background";
  if (shape.hasTextChild && shape.height <= CONTROL_HEIGHT && shape.childCount <= 3) return "action";
  if (shape.childCount > 0) return "surface";
  return "background";
}

export type RoleVotes = Partial<Record<ColorRole, number>>;

export function addVote(votes: RoleVotes, role: ColorRole, count = 1): RoleVotes {
  votes[role] = (votes[role] ?? 0) + count;
  return votes;
}

/** A role that most uses of the color point to and that differs from the current one; undefined when the evidence is weak or agrees. */
export function suggestRole(votes: RoleVotes | undefined, category: string): { role: ColorRole; share: number; uses: number } | undefined {
  if (!votes) return undefined;
  const entries = Object.entries(votes) as Array<[ColorRole, number]>;
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  if (!total) return undefined;
  const [role, uses] = entries.sort((a, b) => b[1] - a[1])[0];
  const share = uses / total;
  if (share < 0.6 || role === roleOf(category)) return undefined;
  return { role, share, uses };
}
