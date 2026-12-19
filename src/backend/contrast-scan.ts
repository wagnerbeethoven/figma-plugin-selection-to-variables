import type { NodeEntry } from "./scan-items";
import { blend, isLargeText, toHex, type ContrastPair, type ContrastScan, type Rgba } from "../shared/contrast";

const MAX_PAIRS = 500;
const DEFAULT_FONT_SIZE = 14;
/** How many lower siblings are checked for a covering shape; keeps flat frames with thousands of layers fast. */
const SIBLING_LOOKBACK = 40;

const opacityOf = (node: SceneNode) => (node as { opacity?: number }).opacity ?? 1;

type Solid = { color: Rgba } | "unknown" | undefined;

/** The top-most visible fill of a node: a solid color, "unknown" for gradients, images or translucent paints, or undefined when it has none. */
function topFill(node: SceneNode): Solid {
  const fills = (node as { fills?: readonly Paint[] | symbol }).fills;
  if (!Array.isArray(fills)) return undefined;
  const visible = fills.filter(paint => paint.visible !== false);
  if (!visible.length) return undefined;
  const top = visible[visible.length - 1];
  if (top.type !== "SOLID") return "unknown";
  return { color: { r: top.color.r, g: top.color.g, b: top.color.b, a: top.opacity ?? 1 } };
}

const contains = (outer: Rect, inner: Rect) =>
  outer.x - 1 <= inner.x && outer.y - 1 <= inner.y && outer.x + outer.width + 1 >= inner.x + inner.width && outer.y + outer.height + 1 >= inner.y + inner.height;

/**
 * The opaque color behind a text layer: a lower sibling that covers it (for example a rectangle under the label), else the nearest ancestor with a fill.
 * "unknown" when what is behind is a gradient, an image or translucent, undefined when nothing is found.
 */
function backgroundBehind(text: SceneNode): Rgba | "unknown" | undefined {
  const box = (text as { absoluteBoundingBox?: Rect | null }).absoluteBoundingBox;
  let child: SceneNode = text;
  while (child.parent && child.parent.type !== "PAGE" && child.parent.type !== "DOCUMENT") {
    const parent = child.parent as SceneNode & ChildrenMixin;
    const siblings = parent.children;
    const index = siblings.indexOf(child);
    if (box) for (let i = index - 1; i >= Math.max(0, index - SIBLING_LOOKBACK); i--) {
      const sibling = siblings[i], area = (sibling as { absoluteBoundingBox?: Rect | null }).absoluteBoundingBox;
      if (sibling.visible === false || !area || !contains(area, box)) continue;
      const fill = topFill(sibling);
      if (fill === undefined) continue;
      if (fill === "unknown" || opacityOf(sibling) < 1 || fill.color.a < 1) return "unknown";
      return fill.color;
    }
    const own = topFill(parent);
    if (own !== undefined) {
      if (own === "unknown" || opacityOf(parent) < 1 || own.color.a < 1) return "unknown";
      return own.color;
    }
    if (opacityOf(parent) < 1) return "unknown";
    child = parent;
  }
  return undefined;
}

/** Distinct text/background color pairs in the scanned layers, with the number of texts using each. */
export function collectContrast(entries: NodeEntry[]): ContrastScan {
  const pairs = new Map<string, ContrastPair>();
  let skipped = 0;
  for (const { node, trail } of entries) {
    if (node.type !== "TEXT" || node.visible === false) continue;
    const fill = topFill(node);
    if (fill === undefined) continue;
    if (fill === "unknown") { skipped++; continue; }
    const behind = backgroundBehind(node);
    if (behind === undefined || behind === "unknown") { skipped++; continue; }
    const fg = blend({ ...fill.color, a: fill.color.a * opacityOf(node) }, behind);
    const size = typeof node.fontSize === "number" ? node.fontSize : DEFAULT_FONT_SIZE;
    const style = typeof node.fontName === "object" ? node.fontName.style : "";
    const large = isLargeText(size, /bold|black|heavy/i.test(style));
    const key = `${toHex(fg)}|${toHex(behind)}|${large ? "L" : "N"}`;
    const existing = pairs.get(key);
    if (existing) { existing.count++; continue; }
    if (pairs.size >= MAX_PAIRS) { skipped++; continue; }
    pairs.set(key, { fg, bg: behind, large, count: 1, sample: trail.join(" > ").slice(0, 80) });
  }
  return { pairs: [...pairs.values()], skipped };
}
