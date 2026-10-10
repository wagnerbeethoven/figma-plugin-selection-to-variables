import { slugify, rgbaToPaletteName, type VariableKind } from "./shared";

export type ExportableValue =
  | {
      r: number;
      g: number;
      b: number;
      a: number;
    }
  | string
  | number;

export type ExportableItem = {
  primitiveName?: string;
  name: string;
  type: VariableKind;
  category: string;
  description: string;
  occurrences: number;
  sources: string[];
  value: ExportableValue;
};

export type TokenLeaf = {
  value: string | number;
  type: "color" | "number" | "string";
  category: string;
  occurrences: number;
  description: string;
  sources: string[];
};

export type TokenTree = {
  [key: string]: TokenTree | TokenLeaf;
};

export function buildTokenTree(items: ExportableItem[]): TokenTree {
  if (items.some(item => item.primitiveName)) {
    const roots = new Map<string, ExportableItem>();
    const aliases: ExportableItem[] = [];
    for (const item of items) {
      const name = item.primitiveName ?? item.name;
      const existing = roots.get(name);
      if (existing && JSON.stringify(existing.value) !== JSON.stringify(item.value)) {
        throw new Error(`Conflicting primitive value: ${name}`);
      }
      if (!existing) roots.set(name, { ...item, name });
      if (item.name !== name) aliases.push({ ...item, value: `{${name.replace(/\//g, ".")}}` });
    }
    return buildRawTree([...roots.values(), ...aliases]);
  }
  const colorItems = items.filter((item) => item.type === "COLOR");
  const otherItems = items.filter((item) => item.type !== "COLOR");

  if (colorItems.length === 0) {
    return buildRawTree(otherItems);
  }

  // One palette entry per unique RGBA value — O(n), no inner find
  const paletteMap = new Map<string, string>();          // valueKey → paletteName
  const valueToItem = new Map<string, ExportableItem>(); // valueKey → first item with that value
  const usedNames = new Map<string, number>();           // baseName → count (collision guard)

  for (const item of colorItems) {
    const rgba = item.value as Extract<ExportableValue, { r: number; g: number; b: number; a: number }>;
    const valueKey = `${rgba.r}:${rgba.g}:${rgba.b}:${rgba.a}`;
    if (!valueToItem.has(valueKey)) valueToItem.set(valueKey, item);
    if (paletteMap.has(valueKey)) continue;

    const baseName = rgbaToPaletteName(rgba.r, rgba.g, rgba.b, rgba.a);
    const count = usedNames.get(baseName) ?? 0;
    usedNames.set(baseName, count + 1);
    paletteMap.set(valueKey, count === 0 ? baseName : `${baseName}-${count + 1}`);
  }

  // Palette items — raw hex/rgba values
  const paletteItems: ExportableItem[] = [];
  for (const [valueKey, paletteName] of paletteMap) {
    const source = valueToItem.get(valueKey)!;
    paletteItems.push({ ...source, name: `color/palette/${paletteName}`, category: "palette" });
  }

  // Semantic items — references to palette. DTCG reference paths nest with ".",
  // while paletteName nests with "/" (family/shade) — convert for this reference only.
  const semanticItems: ExportableItem[] = colorItems.map((item) => {
    const rgba = item.value as Extract<ExportableValue, { r: number; g: number; b: number; a: number }>;
    const valueKey = `${rgba.r}:${rgba.g}:${rgba.b}:${rgba.a}`;
    const referencePath = paletteMap.get(valueKey)!.replace(/\//g, ".");
    return { ...item, value: `{color.palette.${referencePath}}` };
  });

  return buildRawTree([...paletteItems, ...semanticItems, ...otherItems]);
}

function buildRawTree(items: ExportableItem[]): TokenTree {
  const root: TokenTree = Object.create(null);

  items.forEach((item) => {
    const path = item.name.split("/").map(segment => segment.trim()).filter(Boolean);
    if (path.length === 0) return;

    let current: TokenTree = root;
    path.forEach((segment, index) => {
      const key = segment.trim();
      if (!key) return;

      if (index === path.length - 1) {
        if (Object.prototype.hasOwnProperty.call(current, key)) {
          throw new Error(`Conflicting token path: ${item.name}`);
        }
        current[key] = buildTokenLeaf(item);
        return;
      }

      if (isTokenLeaf(current[key])) {
        throw new Error(`Conflicting token path: ${item.name}`);
      }
      if (!Object.prototype.hasOwnProperty.call(current, key)) {
        current[key] = Object.create(null);
      }

      current = current[key] as TokenTree;
    });
  });

  return root;
}

export function buildTokenLeaf(item: ExportableItem): TokenLeaf {
  return {
    value: serializeValue(item),
    type: mapTokenType(item.type),
    category: item.category,
    occurrences: item.occurrences,
    description: item.description,
    sources: item.sources
  };
}

export function serializeValue(item: ExportableItem): string | number {
  if (item.type !== "COLOR" || typeof item.value === "string") {
    return item.value as string | number;
  }

  const rgba = item.value as Extract<ExportableValue, { r: number; g: number; b: number; a: number }>;
  const r = Math.round(rgba.r * 255);
  const g = Math.round(rgba.g * 255);
  const b = Math.round(rgba.b * 255);
  const a = Math.round(rgba.a * 1000) / 1000;
  return a === 1 ? `#${toHex(r)}${toHex(g)}${toHex(b)}` : `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function mapTokenType(type: VariableKind): TokenLeaf["type"] {
  if (type === "COLOR") return "color";
  if (type === "FLOAT") return "number";
  return "string";
}

export function buildExportFilename(collectionName: string): string {
  return `${slugify(collectionName || "raw-variables")}.tokens.json`;
}

// rgbaToPaletteName imported from shared.ts

function toHex(value: number): string {
  return value.toString(16).padStart(2, "0");
}

function isTokenLeaf(value: TokenTree[string]): value is TokenLeaf {
  return Boolean(value) && typeof value === "object" && "value" in value && "type" in value;
}
