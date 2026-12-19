/** WCAG contrast between text and its background. Pure functions, no Figma API. */
export type Rgba = { r: number; g: number; b: number; a: number };
export type ContrastPair = { fg: Rgba; bg: Rgba; large: boolean; count: number; sample: string };
/** What a scan found: distinct text/background pairs with their number of uses, and how many texts could not be judged. */
export type ContrastScan = { pairs: ContrastPair[]; skipped: number };

const channel = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const luminance = (c: Rgba) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);

export function contrastRatio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Text over a background with the given alpha mixed in, so a translucent text color is judged as it is seen. */
export function blend(top: Rgba, bottom: Rgba): Rgba {
  const a = top.a;
  return { r: top.r * a + bottom.r * (1 - a), g: top.g * a + bottom.g * (1 - a), b: top.b * a + bottom.b * (1 - a), a: 1 };
}

/** WCAG large text: 24px, or 18.66px (14pt) when bold. */
export const isLargeText = (fontSize: number, bold: boolean) => fontSize >= 24 || (bold && fontSize >= 18.66);

export const requiredRatio = (large: boolean) => (large ? 3 : 4.5);

export function toHex(c: Rgba): string {
  return "#" + [c.r, c.g, c.b].map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}

export type ContrastSummary = {
  pairs: number; failing: number; uses: number; failingUses: number; skipped: number;
  worst: Array<{ fg: string; bg: string; ratio: number; required: number; count: number; sample: string }>;
};

export function summarizeContrast(scan: ContrastScan | undefined): ContrastSummary | undefined {
  if (!scan) return undefined;
  const judged = scan.pairs.map(pair => ({ pair, ratio: contrastRatio(pair.fg, pair.bg), required: requiredRatio(pair.large) }));
  const failing = judged.filter(entry => entry.ratio < entry.required).sort((a, b) => b.pair.count - a.pair.count || a.ratio - b.ratio);
  return {
    pairs: judged.length,
    failing: failing.length,
    uses: judged.reduce((sum, entry) => sum + entry.pair.count, 0),
    failingUses: failing.reduce((sum, entry) => sum + entry.pair.count, 0),
    skipped: scan.skipped,
    worst: failing.slice(0, 3).map(({ pair, ratio, required }) => ({ fg: toHex(pair.fg), bg: toHex(pair.bg), ratio: Math.round(ratio * 100) / 100, required, count: pair.count, sample: pair.sample })),
  };
}
