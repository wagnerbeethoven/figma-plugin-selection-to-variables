import { clusterColors, COMMON_FONT_SIZES, type ColorValue } from "./shared";
import { numericPurpose } from "./naming";

export type AuditItem = { id: string; type: "COLOR" | "STRING" | "FLOAT"; category: string; value: unknown; occurrences?: number };

export type AuditReport = {
  colors: { unique: number; low: number; medium: number; high: number };
  colorStyles: { total: number; nearDuplicates: number };
  fontSizes: { unique: number; offScale: number[] };
  spacing: { unique: number; offGrid: number[] };
  radii: { unique: number };
};

const sortedUnique = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

/** Read-only consistency summary of a scan. Creates nothing. */
export function buildAuditReport(items: AuditItem[], gridUnit = 4, colorStyles: Array<{ name: string; value: ColorValue }> = []): AuditReport {
  const colorEntries = items
    .filter(item => item.type === "COLOR")
    .map(item => ({ id: item.id, value: item.value as ColorValue, weight: item.occurrences ?? 1 }));
  const merged = (tolerance: number) => clusterColors(colorEntries, tolerance).size;

  const numbers = items.filter(item => item.type === "FLOAT").map(item => ({ purpose: numericPurpose(item.category), value: Number(item.value) }));
  const fontSizes = sortedUnique(numbers.filter(n => n.purpose === "typography/font-size").map(n => n.value));
  const spacing = sortedUnique(numbers.filter(n => n.purpose === "spacing").map(n => n.value));
  const radii = sortedUnique(numbers.filter(n => n.purpose === "radius").map(n => n.value));

  const styleMerged = clusterColors(colorStyles.map(style => ({ id: style.name, value: style.value, weight: 1 })), 1.5).size;
  return {
    colorStyles: { total: colorStyles.length, nearDuplicates: styleMerged },
    colors: { unique: colorEntries.length, low: merged(0.5), medium: merged(1), high: merged(1.5) },
    fontSizes: { unique: fontSizes.length, offScale: fontSizes.filter(v => !COMMON_FONT_SIZES.includes(v)) },
    spacing: { unique: spacing.length, offGrid: spacing.filter(v => v % gridUnit !== 0) },
    radii: { unique: radii.length },
  };
}
