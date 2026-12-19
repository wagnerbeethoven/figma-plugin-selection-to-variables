import type { Locale } from "../shared/i18n";

/** Pure formatting helpers for the UI. */
export function parseCustomSteps(input: string): number[] {
  return input
    .split(/[,\s]+/)
    .map((part) => Number(part))
    .filter((n) => Number.isFinite(n) && n > 0);
}

export function rgbaLabel(value: { r: number; g: number; b: number; a: number }) {
  return `rgba(${Math.round(value.r * 255)}, ${Math.round(value.g * 255)}, ${Math.round(value.b * 255)}, ${roundAlpha(value.a)})`;
}

export function roundAlpha(value: number) {
  return Number(value.toFixed(3));
}

export function summarizeEffects(effects: Array<Record<string, unknown>>) {
  return effects
    .map((effect) => {
      const type = String(effect.type ?? "EFFECT").toLowerCase().replace(/_/g, " ");
      const radius = typeof effect.radius === "number" ? `${effect.radius}px` : "";
      return [type, radius].filter(Boolean).join(" ");
    })
    .join(" | ");
}

export function formatBuildDate(isoDate: string, locale: Locale): string {
  try {
    const date = new Date(isoDate + "T12:00:00");
    const intlLocale = locale === "pt-BR" ? "pt-BR" : locale === "es" ? "es-ES" : "en-US";
    return date.toLocaleDateString(intlLocale, { day: "numeric", month: "long", year: "numeric" });
  } catch {
    return isoDate;
  }
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatTextStyleValue(item: { signature?: { lineHeight?: { unit?: string; value?: number }; fontSize?: number } }) {
  const lineHeightUnit = item.signature?.lineHeight?.unit ?? "AUTO";
  const lineHeightValue = item.signature?.lineHeight?.value ?? 0;
  const fontSize = item.signature?.fontSize ?? 0;
  const lineHeight = lineHeightUnit === "AUTO" ? "auto" : `${lineHeightValue}${lineHeightUnit === "PIXELS" ? "px" : "%"}`;
  return `${fontSize}px / ${lineHeight}`;
}

/** "#RRGGBB", with the opacity appended when it is not 100%. */
export function rgbaToHex(value: { r: number; g: number; b: number; a: number }): string {
  const hex = [value.r, value.g, value.b].map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
  return "#" + hex + (value.a < 1 ? ` · ${Math.round(value.a * 100)}%` : "");
}
