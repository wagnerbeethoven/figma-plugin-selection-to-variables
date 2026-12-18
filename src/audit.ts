import { clusterColors, type ColorValue } from "./shared";
import { numericPurpose } from "./naming";

export type AuditItem = { id: string; type: "COLOR" | "STRING" | "FLOAT"; category: string; value: unknown; occurrences?: number };

export type AuditReport = {
  colors: { unique: number; low: number; medium: number; high: number };
  fontSizes: { unique: number; offScale: number[] };
  spacing: { unique: number; offGrid: number[] };
  radii: { unique: number };
};

/** Common type-scale steps; sizes outside this list are reported, not rejected. */
export const COMMON_FONT_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 96];

const sortedUnique = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

/** Read-only consistency summary of a scan. Creates nothing. */
export function buildAuditReport(items: AuditItem[], gridUnit = 4): AuditReport {
  const colorEntries = items
    .filter(item => item.type === "COLOR")
    .map(item => ({ id: item.id, value: item.value as ColorValue, weight: item.occurrences ?? 1 }));
  const merged = (tolerance: number) => clusterColors(colorEntries, tolerance).size;

  const numbers = items.filter(item => item.type === "FLOAT").map(item => ({ purpose: numericPurpose(item.category), value: Number(item.value) }));
  const fontSizes = sortedUnique(numbers.filter(n => n.purpose === "typography/font-size").map(n => n.value));
  const spacing = sortedUnique(numbers.filter(n => n.purpose === "spacing").map(n => n.value));
  const radii = sortedUnique(numbers.filter(n => n.purpose === "radius").map(n => n.value));

  return {
    colors: { unique: colorEntries.length, low: merged(1), medium: merged(2), high: merged(3) },
    fontSizes: { unique: fontSizes.length, offScale: fontSizes.filter(v => !COMMON_FONT_SIZES.includes(v)) },
    spacing: { unique: spacing.length, offGrid: spacing.filter(v => v % gridUnit !== 0) },
    radii: { unique: radii.length },
  };
}
