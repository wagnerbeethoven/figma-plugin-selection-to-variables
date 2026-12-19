import { suggestedName, primitiveName, semanticContext, type NamingMode, type TokenBinding } from "../shared/naming";
import { hasSome, inferRole, round, type VariableKind } from "../shared/shared";
import { addVote, roleFromShape, type NodeShape, type RoleVotes } from "../shared/color-role";
import { type RgbaValue, rgbaFromPaint, rgbaLabel, isRgbaValue } from "./value-helpers";

export type NodeEntry = { node: SceneNode; trail: string[] };
export type ItemGroup = "colors" | "texts" | "sizes";

export type RawItem = {
  primitiveName: string;
  bindings: TokenBinding[];
  id: string;
  group: ItemGroup;
  category: string;
  name: string;
  type: VariableKind;
  value: RgbaValue | string | number;
  description: string;
  occurrences: number;
  sources: string[];
  /** For colors: how many uses point to each role, judged from the layer's shape. */
  roleVotes?: RoleVotes;
};

let namingMode: NamingMode = "primitive";
export function setNamingMode(mode: NamingMode) { namingMode = mode; }

/** Collects token candidates (colors, text, sizes, spacing) from layers. */
export function flattenSelection(roots: readonly SceneNode[]): NodeEntry[] {
  const entries: NodeEntry[] = [];
  const seen = new Set<string>();
  const stack = roots.map(node => ({ node, trail: [node.name] })).reverse();
  while (stack.length) {
    const entry = stack.pop()!;
    if (seen.has(entry.node.id)) continue;
    seen.add(entry.node.id); entries.push(entry);
    if ("children" in entry.node) for (const child of [...entry.node.children].reverse()) stack.push({ node: child, trail: [...entry.trail, child.name] });
  }
  return entries;
}

function shapeOf(node: SceneNode, field: "fills" | "strokes", trail: string[]): NodeShape {
  const children = "children" in node ? node.children : [];
  return {
    type: node.type, field,
    width: "width" in node ? node.width : 0, height: "height" in node ? node.height : 0,
    childCount: children.length, hasTextChild: children.some(child => child.type === "TEXT"),
    isRoot: trail.length === 1,
  };
}

export function collectColorItems(node: SceneNode, items: Map<string, RawItem>, trail: string[]) {
  for (const field of ["fills", "strokes"] as const) {
    if (!(field in node)) continue;
    const paints = (node as SceneNode & { fills?: readonly Paint[] | symbol; strokes?: readonly Paint[] })[field];
    if (!Array.isArray(paints)) continue;
    const category = field === "strokes" ? "border/" + semanticContext(trail).role : inferColorCategory(node, trail);
    paints.forEach((paint: Paint, paintIndex: number) => {
      if (paint.type !== "SOLID" || paint.visible === false) return;
      const value = rgbaFromPaint(paint);
      const baseKey = "color:" + [value.r, value.g, value.b, value.a].join(":");
      const key = namingMode === "semantic" ? category + ":" + semanticContext(trail).state + ":" + baseKey : baseKey;
      upsertItem(items, key, { id: key, group: "colors", category, type: "COLOR",
        name: suggestedName(namingMode, "COLOR", category, value, trail), primitiveName: primitiveName("COLOR", category, value),
        bindings: [{ nodeId: node.id, field, paintIndex }], value, description: rgbaLabel(value), occurrences: 1, sources: [trail.join(" > ")],
        roleVotes: addVote({}, roleFromShape(shapeOf(node, field, trail))) });
    });
  }
}

export function collectTextItems(node: TextNode, items: Map<string, RawItem>, trail: string[]) {
  const trimmedText = node.characters.trim();
  const textCategory = inferTextContentCategory(node, trimmedText, trail);
  if (trimmedText) {
    const baseKey = `text:${trimmedText}`;
    const key = namingMode === "semantic" ? `${suggestedName(namingMode, "STRING", textCategory, trimmedText, trail)}:${baseKey}` : baseKey;
    upsertItem(items, key, {
      id: key,
      group: "texts",
      category: textCategory,
      type: "STRING",
      name: suggestedName(namingMode, "STRING", textCategory, trimmedText, trail),
      primitiveName: primitiveName("STRING", textCategory, trimmedText),
      bindings: [{ nodeId: node.id, field: "characters" }],
      value: trimmedText,
      description: trimmedText,
      occurrences: 1,
      sources: [trail.join(" > ")]
    });
  }

  if (typeof node.fontSize === "number") {
    const sz = round(node.fontSize);
    const key = numericItemKey("typography/font-size", sz, trail);
    upsertItem(items, key, {
      id: key,
      group: "sizes",
      category: "typography/font-size",
      type: "FLOAT",
      name: suggestedName(namingMode, "FLOAT", "typography/font-size", sz, trail),
      primitiveName: primitiveName("FLOAT", "typography/font-size", sz),
      bindings: [{ nodeId: node.id, field: "fontSize" }],
      value: sz,
      description: `${sz}px`,
      occurrences: 1,
      sources: [trail.join(" > ")]
    });
  }

  if (node.lineHeight !== figma.mixed && node.lineHeight.unit === "PIXELS") {
    const value = round(node.lineHeight.value);
    const key = numericItemKey("typography/line-height", value, trail);
    upsertItem(items, key, {
      id: key,
      group: "sizes",
      category: "typography/line-height",
      type: "FLOAT",
      name: suggestedName(namingMode, "FLOAT", "typography/line-height", value, trail),
      primitiveName: primitiveName("FLOAT", "typography/line-height", value),
      bindings: [{ nodeId: node.id, field: "lineHeight" }],
      value,
      description: `${value}px`,
      occurrences: 1,
      sources: [trail.join(" > ")]
    });
  }
}

export function collectSizeItems(node: SceneNode, items: Map<string, RawItem>, trail: string[]) {
  collectAutoLayoutSpacing(node, items, trail);

  // Only collect width/height from semantically meaningful contexts — not generic wrappers
  const context = getSemanticContext(node, trail);
  const hasMeaningfulSizeContext =
    hasSome(context, ["icon"]) ||
    hasSome(context, ["button"]) ||
    hasSome(context, ["avatar"]) ||
    hasSome(context, ["image"]) ||
    hasSome(context, ["card"]) ||
    hasSome(context, ["badge"]) ||
    hasSome(context, ["chip"]) ||
    hasSome(context, ["tag"]) ||
    hasSome(context, ["thumbnail"]);

  if (hasMeaningfulSizeContext && "width" in node) {
    const width = round(node.width);
    const category = inferSizeCategory("width", node, trail);
    const widthKey = numericItemKey(category, width, trail);
    upsertItem(items, widthKey, {
      id: widthKey,
      group: "sizes",
      category,
      type: "FLOAT",
      name: suggestedName(namingMode, "FLOAT", category, width, trail),
      primitiveName: primitiveName("FLOAT", category, width),
      bindings: [{ nodeId: node.id, field: "width" }],
      value: width,
      description: `${width}px`,
      occurrences: 1,
      sources: [trail.join(" > ")]
    });
  }

  if (hasMeaningfulSizeContext && "height" in node) {
    const height = round(node.height);
    const category = inferSizeCategory("height", node, trail);
    const heightKey = numericItemKey(category, height, trail);
    upsertItem(items, heightKey, {
      id: heightKey,
      group: "sizes",
      category,
      type: "FLOAT",
      name: suggestedName(namingMode, "FLOAT", category, height, trail),
      primitiveName: primitiveName("FLOAT", category, height),
      bindings: [{ nodeId: node.id, field: "height" }],
      value: height,
      description: `${height}px`,
      occurrences: 1,
      sources: [trail.join(" > ")]
    });
  }

  if ("cornerRadius" in node && typeof node.cornerRadius === "number" && node.cornerRadius > 0) {
    const radius = round(node.cornerRadius);
    const radiusKey = numericItemKey("shape/radius", radius, trail);
    upsertItem(items, radiusKey, {
      id: radiusKey,
      group: "sizes",
      category: "shape/radius",
      type: "FLOAT",
      name: suggestedName(namingMode, "FLOAT", "shape/radius", radius, trail),
      primitiveName: primitiveName("FLOAT", "shape/radius", radius),
      bindings: [{ nodeId: node.id, field: "cornerRadius" }],
      value: radius,
      description: `${radius}px`,
      occurrences: 1,
      sources: [trail.join(" > ")]
    });
  }
}

export function collectAutoLayoutSpacing(node: SceneNode, items: Map<string, RawItem>, trail: string[]) {
  if (!("layoutMode" in node) || node.layoutMode === "NONE") {
    return;
  }

  if ("itemSpacing" in node && typeof node.itemSpacing === "number") {
    const gap = round(node.itemSpacing);
    const key = numericItemKey("layout/gap", gap, trail);
    upsertItem(items, key, {
      id: key,
      group: "sizes",
      category: "layout/gap",
      type: "FLOAT",
      name: suggestedName(namingMode, "FLOAT", "layout/gap", gap, trail),
      primitiveName: primitiveName("FLOAT", "layout/gap", gap),
      bindings: [{ nodeId: node.id, field: "itemSpacing" }],
      value: gap,
      description: `${gap}px`,
      occurrences: 1,
      sources: [trail.join(" > ")]
    });
  }

  const paddings = [
    ["top", node.paddingTop],
    ["right", node.paddingRight],
    ["bottom", node.paddingBottom],
    ["left", node.paddingLeft]
  ] as const;

  for (const [_side, rawValue] of paddings) {
    if (typeof rawValue !== "number" || rawValue <= 0) {
      continue;
    }

    const value = round(rawValue);
    const key = numericItemKey("layout/padding", value, trail);
    upsertItem(items, key, {
      id: key,
      group: "sizes",
      category: "layout/padding",
      type: "FLOAT",
      name: suggestedName(namingMode, "FLOAT", "layout/padding", value, trail),
      primitiveName: primitiveName("FLOAT", "layout/padding", value),
      bindings: [{ nodeId: node.id, field: `padding${_side[0].toUpperCase()}${_side.slice(1)}` }],
      value,
      description: `${value}px`,
      occurrences: 1,
      sources: [trail.join(" > ")]
    });
  }
}

export function disambiguateNames<T extends { name: string }>(items: T[]): T[] {
  const count = new Map<string, number>();
  for (const item of items) {
    count.set(item.name, (count.get(item.name) ?? 0) + 1);
  }
  const index = new Map<string, number>();
  for (const item of items) {
    if ((count.get(item.name) ?? 1) <= 1) continue;
    const i = (index.get(item.name) ?? 0) + 1;
    index.set(item.name, i);
    if (i > 1) item.name = `${item.name}-${i}`;
  }
  return items;
}

export function upsertItem(items: Map<string, RawItem>, key: string, incoming: RawItem) {
  const existing = items.get(key);
  if (!existing) {
    items.set(key, incoming);
    return;
  }

  existing.occurrences += 1;
  existing.bindings.push(...incoming.bindings);
  if (incoming.roleVotes) {
    existing.roleVotes ??= {};
    for (const [role, count] of Object.entries(incoming.roleVotes)) addVote(existing.roleVotes, role as keyof RoleVotes, count);
  }
  const sourceSet = new Set([...existing.sources, ...incoming.sources]);
  existing.sources = [...sourceSet].slice(0, 8);
}

export function inferColorCategory(node: SceneNode, trail: string[]): string {
  const { role, component } = semanticContext(trail);
  const roleSuffix = role === "neutral" ? "" : `/${role}`;

  if (node.type === "TEXT") {
    return `text${roleSuffix}`;
  }

  const borderKeyword = ["stroke", "border", "outline"].find((k) => hasSome(node.name, [k]));
  if (borderKeyword) {
    return `border/${borderKeyword}${roleSuffix}`;
  }
  if (component === "icon") {
    return `icon${roleSuffix}`;
  }
  const surfaceKeyword = ["card", "modal"].find(k => component === k);
  if (surfaceKeyword) {
    return `surface/${surfaceKeyword}${roleSuffix}`;
  }
  const actionKeyword = ["button", "input", "tag", "badge", "chip"].find(k => component === k);
  if (actionKeyword) {
    return `action/${actionKeyword}${roleSuffix}`;
  }
  return `background${roleSuffix}`;
}

export function inferTextContentCategory(node: TextNode, value: string, trail: string[]): string {
  const context = getSemanticContext(node, trail);
  const text = `${context} ${value}`.toLowerCase();
  const role = inferRole(text);

  if (hasSome(text, ["title"]) || hasSome(text, ["heading"]) || hasSome(text, ["hero"])) {
    return role === "neutral" ? "heading" : `heading/${role}`;
  }
  if (hasSome(text, ["label"]) || hasSome(text, ["field"])) {
    return role === "neutral" ? "label" : `label/${role}`;
  }
  if (hasSome(text, ["button"]) || hasSome(text, ["cta"])) {
    return role === "neutral" ? "action" : `action/${role}`;
  }
  if (value.length > 80 || hasSome(text, ["paragraph"]) || hasSome(text, ["description"])) {
    return role === "neutral" ? "body" : `body/${role}`;
  }
  return role === "neutral" ? "content" : `content/${role}`;
}

export function inferSizeCategory(axis: "width" | "height", node: SceneNode, trail: string[]): string {
  const context = getSemanticContext(node, trail);

  if (hasSome(context, ["icon"])) {
    return `icon/${axis}`;
  }
  if (hasSome(context, ["button"])) {
    return `component/${axis}`;
  }
  if (hasSome(context, ["avatar"]) || hasSome(context, ["image"])) {
    return `media/${axis}`;
  }
  if (hasSome(context, ["card"]) || hasSome(context, ["container"]) || hasSome(context, ["frame"])) {
    return `layout/${axis}`;
  }
  return `dimension/${axis}`;
}

export function getSemanticContext(node: SceneNode, trail: string[]): string {
  return `${node.type} ${trail.join(" ")}`.toLowerCase();
}

export function numericItemKey(category: string, value: number, trail: string[]): string {
  const base = primitiveName("FLOAT", category, value);
  return namingMode === "semantic" ? suggestedName(namingMode, "FLOAT", category, value, trail) + ":" + round(value) : base;
}

/** Stable key for deduplicating variables by value across any collection. */
export function varValueKey(type: string, value: unknown): string | null {
  if (type === "COLOR" && isRgbaValue(value as VariableValue)) {
    const v = value as { r: number; g: number; b: number; a: number };
    return `color:${Math.round(v.r * 255)}:${Math.round(v.g * 255)}:${Math.round(v.b * 255)}:${Math.round(v.a * 1000)}`;
  }
  if (type === "FLOAT" && typeof value === "number") return `float:${Math.round(value * 1000)}`;
  if (type === "STRING" && typeof value === "string") return `str:${value}`;
  return null;
}

// ── Root/primitive variables (grid scale + color palette aliasing) ────────────
