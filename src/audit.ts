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

/**
 * 0-100 consistency score. Each category with data contributes the share of its values that are
 * clearly redundant or off-standard (colors absorbed at Medium, near-duplicate styles, off-scale
 * font sizes, off-grid spacing); the score is 100 minus the average share. Null when nothing is scored.
 */
export function consistencyScore(report: AuditReport): number | null {
  const shares: number[] = [];
  if (report.colors.unique > 0) shares.push(report.colors.medium / report.colors.unique);
  if (report.colorStyles.total > 0) shares.push(report.colorStyles.nearDuplicates / report.colorStyles.total);
  if (report.fontSizes.unique > 0) shares.push(report.fontSizes.offScale.length / report.fontSizes.unique);
  if (report.spacing.unique > 0) shares.push(report.spacing.offGrid.length / report.spacing.unique);
  if (shares.length === 0) return null;
  const average = shares.reduce((sum, share) => sum + share, 0) / shares.length;
  return Math.round(100 * (1 - average));
}

const csvCell = (value: string | number) => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Language-neutral CSV: one row per metric (area, metric, value). */
export function auditToCsv(report: AuditReport, score: number | null): string {
  const rows: Array<[string, string, string | number]> = [
    ["summary", "consistency_score", score ?? ""],
    ["colors", "unique", report.colors.unique],
    ["colors", "absorbed_low", report.colors.low],
    ["colors", "absorbed_medium", report.colors.medium],
    ["colors", "absorbed_high", report.colors.high],
    ["color_styles", "total", report.colorStyles.total],
    ["color_styles", "near_duplicates", report.colorStyles.nearDuplicates],
    ["font_sizes", "unique", report.fontSizes.unique],
    ["font_sizes", "off_scale_count", report.fontSizes.offScale.length],
    ["font_sizes", "off_scale_values", report.fontSizes.offScale.join(" ")],
    ["spacing", "unique", report.spacing.unique],
    ["spacing", "off_grid_count", report.spacing.offGrid.length],
    ["spacing", "off_grid_values", report.spacing.offGrid.join(" ")],
    ["radii", "unique", report.radii.unique],
  ];
  return ["area,metric,value", ...rows.map(row => row.map(csvCell).join(","))].join("\n") + "\n";
}

/** Markdown built from already-translated lines so it matches what the user sees. */
export function auditToMarkdown(title: string, lines: string[]): string {
  return `# ${title}\n\n${lines.map(line => `- ${line}`).join("\n")}\n`;
}

const sortedUnique =(values: number[]) => [...new Set(values)].sort((a, b) => a - b);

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

type Translate = (key: string, params?: Record<string, string | number>) => string;

/** Lines shown in the consistency report, in order. Empty categories are omitted. */
export function buildAuditLines(report: AuditReport, score: number | null, projected: number | null, translate: Translate): string[] {
  const list = (values: number[]) => values.slice(0, 8).join(", ") + (values.length > 8 ? "…" : "");
  const noEmptyList = (text: string) => text.replace(/\s*\(\)/, "");
  return [
    ...(score === null ? [] : [translate("audit_score", { score })]),
    ...(score !== null && projected !== null && projected !== score ? [translate("audit_score_projected", { score: projected })] : []),
    ...(report.colors.unique > 0 ? [translate("audit_colors", report.colors)] : []),
    ...(report.fontSizes.unique > 0 ? [noEmptyList(translate("audit_font_sizes", { unique: report.fontSizes.unique, off: report.fontSizes.offScale.length, list: list(report.fontSizes.offScale) }))] : []),
    ...(report.spacing.unique > 0 ? [noEmptyList(translate("audit_spacing", { unique: report.spacing.unique, off: report.spacing.offGrid.length, list: list(report.spacing.offGrid) }))] : []),
    ...(report.radii.unique > 0 ? [translate("audit_radii", report.radii)] : []),
    ...(report.colorStyles.nearDuplicates ? [translate("audit_color_styles", report.colorStyles)] : []),
  ];
}
