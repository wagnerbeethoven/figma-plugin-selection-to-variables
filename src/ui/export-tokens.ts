import { slugify, rgbaToPaletteName, type VariableKind } from "../shared/shared";
import { scopesForItem, webCodeSyntax } from "../shared/variable-meta";
import type { RoleVotes } from "../shared/color-role";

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
  roleVotes?: RoleVotes;
  roleEdited?: boolean;
  /** A shared value that other tokens reference: hidden from publishing, usable anywhere. */
  primitive?: boolean;
};

export type TokenLeaf = {
  value: string | number;
  type: "color" | "number" | "string";
  category: string;
  occurrences: number;
  description: string;
  sources: string[];
  /** Where the variable can be picked in Figma; omitted for primitives. */
  scopes?: string[];
  hiddenFromPublishing?: boolean;
  codeSyntax: string;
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
      if (!existing) roots.set(name, { ...item, name, primitive: item.name !== name });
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
    paletteItems.push({ ...source, name: `color/palette/${paletteName}`, category: "palette", primitive: true });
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
    sources: item.sources,
    ...(item.primitive ? { hiddenFromPublishing: true } : { scopes: scopesForItem(item) as string[] }),
    codeSyntax: webCodeSyntax(item.name),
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

/** Figma's export spells some scopes differently from the plugin API (seen: STROKE_COLOR is written STROKE). */
const FIGMA_EXPORT_SCOPE: Record<string, string> = { STROKE_COLOR: "STROKE" };

export type ExportFormat = "json" | "dtcg" | "css" | "tailwind";

export const EXPORT_FORMATS: ExportFormat[] = ["json", "dtcg", "css", "tailwind"];

type FlatToken = { path: string[]; leaf: TokenLeaf };

function flattenTree(tree: TokenTree, prefix: string[] = [], out: FlatToken[] = []): FlatToken[] {
  for (const key of Object.keys(tree)) {
    const node = tree[key];
    if (isTokenLeaf(node)) out.push({ path: [...prefix, key], leaf: node });
    else flattenTree(node, [...prefix, key], out);
  }
  return out;
}

const REFERENCE = /^\{([^}]+)\}$/;

function cssName(path: string[]): string {
  return "--" + path.map(part => slugify(part)).filter(Boolean).join("-");
}

function isPixelValue(token: FlatToken): boolean {
  return token.leaf.type === "number";
}

function cssValue(token: FlatToken, tokens: FlatToken[]): string {
  const value = token.leaf.value;
  if (typeof value === "string") {
    const match = REFERENCE.exec(value);
    if (match) {
      const target = tokens.find(other => other.path.join(".") === match[1]);
      if (target) return `var(${cssName(target.path)})`;
    }
    return token.leaf.type === "string" ? JSON.stringify(value) : value;
  }
  return isPixelValue(token) ? `${value}px` : String(value);
}

/** Resolves "{a.b}" references to the final literal; unresolved references return undefined. */
function resolveLeaf(token: FlatToken, tokens: FlatToken[], depth = 0): string | number | undefined {
  const value = token.leaf.value;
  if (typeof value !== "string") return value;
  const match = REFERENCE.exec(value);
  if (!match) return value;
  if (depth > 10) return undefined;
  const target = tokens.find(other => other.path.join(".") === match[1]);
  return target ? resolveLeaf(target, tokens, depth + 1) : undefined;
}

function tailwindKey(path: string[]): string {
  const drop = new Set(["primitive", "color", "colors", "spacing", "radius", "font-size", "typography", "layout", "shape", "gap", "padding"]);
  const parts = path.filter(part => !drop.has(part));
  return slugify((parts.length ? parts : path).join("-"));
}

export function formatTokens(tree: TokenTree, format: ExportFormat, meta?: Record<string, unknown>): string {
  const tokens = flattenTree(tree);
  if (format === "json") return JSON.stringify({ meta, tokens: tree }, null, 2);

  if (format === "dtcg") {
    const out: Record<string, unknown> = {};
    for (const { path, leaf } of tokens) {
      let node = out;
      path.slice(0, -1).forEach(part => { node = (node[part] ??= {}) as Record<string, unknown>; });
      const isRef = typeof leaf.value === "string" && REFERENCE.test(leaf.value);
      const type = leaf.type === "number" ? "dimension" : leaf.type;
      node[path[path.length - 1]] = {
        $value: leaf.type === "number" && !isRef ? `${leaf.value}px` : leaf.value,
        $type: type,
        ...(leaf.description ? { $description: leaf.description } : {}),
        // Flat "com.figma.*" keys, as Figma's own export writes them.
        $extensions: {
          ...(leaf.scopes ? { "com.figma.scopes": leaf.scopes.map(scope => FIGMA_EXPORT_SCOPE[scope] ?? scope) } : {}),
          ...(leaf.hiddenFromPublishing ? { "com.figma.hiddenFromPublishing": true } : {}),
          "com.figma.codeSyntax": { WEB: leaf.codeSyntax },
        },
      };
    }
    return JSON.stringify(out, null, 2);
  }

  if (format === "css") {
    const lines = tokens.map(token => `  ${cssName(token.path)}: ${cssValue(token, tokens)};`);
    return `:root {\n${lines.join("\n")}\n}\n`;
  }

  const colors: Record<string, string> = {}, spacing: Record<string, string> = {}, borderRadius: Record<string, string> = {}, fontSize: Record<string, string> = {};
  for (const token of tokens) {
    const value = resolveLeaf(token, tokens);
    if (value === undefined) continue;
    const joined = token.path.join("/");
    const key = tailwindKey(token.path);
    if (!key) continue;
    if (token.leaf.type === "color") colors[key] = String(value);
    else if (token.leaf.type === "number" && /radius/.test(joined)) borderRadius[key] = `${value}px`;
    else if (token.leaf.type === "number" && /font-size/.test(joined)) fontSize[key] = `${value}px`;
    else if (token.leaf.type === "number" && /spacing|gap|padding/.test(joined)) spacing[key] = `${value}px`;
  }
  const extend: Record<string, Record<string, string>> = { colors, spacing, borderRadius, fontSize };
  for (const k of Object.keys(extend)) if (!Object.keys(extend[k]).length) delete extend[k];
  return `/** @type {import('tailwindcss').Config} */\nmodule.exports = {\n  theme: {\n    extend: ${JSON.stringify(extend, null, 2).replace(/\n/g, "\n    ")}\n  }\n};\n`;
}

export function exportFileInfo(collectionName: string, format: ExportFormat): { filename: string; mime: string } {
  const base = slugify(collectionName || "raw-variables");
  if (format === "css") return { filename: `${base}.tokens.css`, mime: "text/css" };
  if (format === "tailwind") return { filename: `${base}.tailwind.config.js`, mime: "text/javascript" };
  if (format === "dtcg") return { filename: `${base}.dtcg.tokens.json`, mime: "application/json" };
  return { filename: buildExportFilename(collectionName), mime: "application/json" };
}
