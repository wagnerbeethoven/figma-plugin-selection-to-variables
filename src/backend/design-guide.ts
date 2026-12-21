import { postToUi } from "./post";
import { guideText } from "../shared/guide-i18n";
import { type Locale, t } from "../shared/i18n";

type RgbaValue = { r: number; g: number; b: number; a: number };

/** Services the guide generator needs from the plugin entry point. */
export type DesignGuideHost = {
  loadFont: (font: FontName) => Promise<void>;
  postFeedback: (level: "info" | "success" | "warning" | "error", message: string) => void;
  requestId: () => number | undefined;
};

export type GenerateDesignSystemPayload = {
  type: "generate-design-system";
  locale?: Locale;
  colorItems: Array<{ name: string; value: RgbaValue; primitiveName?: string }>;
  colorStyles: Array<{ name: string; value: RgbaValue }>;
  textStyles: Array<{
    name: string;
    signature: {
      fontName: { family: string; style: string };
      fontSize: number;
      lineHeight: { unit: string; value?: number };
    };
  }>;
  sizeItems: Array<{ name: string; value: number; category: string; primitiveName?: string }>;
  effectStyles: Array<{ name: string; effects: Array<Record<string, unknown>> }>;
};

let currentLocale: Locale = "en";
let host: DesignGuideHost;

// ── Design System Frame Generator ─────────────────────────────────────────────


// ── Design System Generator ───────────────────────────────────────────────────

const DS_W  = 1440;
const DS_P  = 48;
const DS_CW = DS_W - DS_P * 2; // 1344
const guideMissingFonts = new Set<string>();

export async function generateDesignSystem(payload: GenerateDesignSystemPayload, services: DesignGuideHost) {
  host = services;
  if (payload.locale) currentLocale = payload.locale;
  const frames: FrameNode[] = [];
  guideMissingFonts.clear();
  const progress = async (section: string) => {
    postToUi({ type: "guide-progress", requestId: host.requestId(), message: section });
    host.postFeedback("info", section);
    // Give the UI a chance to paint before creating the next section.
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  };
  let failed = false;
  try {
  await progress(guideText("fonts", currentLocale));
  await host.loadFont({ family: "Inter", style: "Regular" });
  await host.loadFont({ family: "Inter", style: "Medium" });
  await host.loadFont({ family: "Inter", style: "Bold" });

  const cx = Math.round(figma.viewport.center.x - DS_W / 2);
  let cy = Math.round(figma.viewport.center.y - 300);
  const GAP = 40;

  const place = (f: FrameNode) => {
    f.x = cx; f.y = cy;
    figma.currentPage.appendChild(f);
    cy += f.height + GAP;
    frames.push(f);
  };

  const hasColors  = payload.colorItems.length > 0 || payload.colorStyles.length > 0;
  const hasType    = payload.textStyles.length > 0;
  const hasRadius  = payload.sizeItems.some(s => s.category === "shape/radius");
  const hasSpacing = payload.sizeItems.some(s => s.category.startsWith("layout/"));
  const hasFx      = payload.effectStyles.length > 0;

  if (hasColors) {
    await progress(guideText("generating", currentLocale, { section: guideText("colors", currentLocale) }));
    place(await dsBuildColors(payload));
  }
  if (hasType) {
    await progress(guideText("generating", currentLocale, { section: guideText("typography", currentLocale) }));
    place(await dsBuildTypography(payload));
  }
  if (hasRadius || hasSpacing || hasFx) {
    await progress(guideText("generating", currentLocale, { section: guideText("scalesEffects", currentLocale) }));
    place(dsBuildScaleAndEffects(payload));
  }

  if (frames.length) figma.viewport.scrollAndZoomIntoView(frames);
  figma.notify(t("backend_design_system_generated", currentLocale));
  host.postFeedback("success", t("backend_design_system_generated", currentLocale));
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    postToUi({ type: "guide-summary", requestId: host.requestId(), count: frames.length, failed, missingFonts: [...guideMissingFonts] });
  }
}

/** Primitive color names carry "-<hex>[-aNN][-hash]" for uniqueness; the guide shows the hex separately, so hide that tail. */
function dsDisplayName(name: string): string {
  return name.startsWith("primitive/color/") ? name.replace(/-[0-9a-f]{6}(-a\d+)?(-[0-9a-z]{4,8})?$/, "$1") : name;
}

// ── Colors frame ──────────────────────────────────────────────────────────────

async function dsBuildColors(payload: GenerateDesignSystemPayload): Promise<FrameNode> {
  const frame = dsSectionFrame(guideText("colors", currentLocale));
  dsSectionHeader(frame, guideText("paletteTokens", currentLocale), guideText("colors", currentLocale));

  const all = [
    ...payload.colorItems.map(c => ({ name: c.name, value: c.value, primitiveName: c.primitiveName })),
    ...payload.colorStyles.map(c => ({ name: c.name, value: c.value, primitiveName: undefined }))
  ];

  if (all.length > 0) {
    frame.appendChild(dsSubLabel(guideText("palette", currentLocale)));

    // Wrapping swatch grid — FIXED primary width so wrap actually works
    const grid = figma.createFrame();
    grid.name = "swatches";
    grid.layoutMode = "HORIZONTAL";
    grid.primaryAxisSizingMode = "FIXED";
    grid.counterAxisSizingMode = "AUTO";
    grid.resize(DS_CW, 100);
    grid.itemSpacing = 12;
    grid.counterAxisSpacing = 16;
    grid.layoutWrap = "WRAP";
    grid.fills = [];

    for (const item of all) {
      const card = dsVStack(item.name, 6);
      card.counterAxisSizingMode = "FIXED"; card.resize(240, 100);
      const rect = figma.createRectangle();
      rect.resize(160, 96);
      rect.cornerRadius = 8;
      rect.fills = [{ type: "SOLID", color: { r: item.value.r, g: item.value.g, b: item.value.b }, opacity: item.value.a }];
      rect.strokes = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: 0.07 }];
      rect.strokeWeight = 1;
      const lbl = dsT(dsDisplayName(item.name), 12, "Medium", DS_DARK);
      dsWrap(lbl, 240);
      const hex = dsHex(item.value);
      const hexLbl = dsT(hex, 9, "Regular", DS_MUTED);
      dsWrap(hexLbl, 240);
      card.appendChild(rect);
      card.appendChild(lbl);
      if (item.primitiveName) card.appendChild(dsWrap(dsT("→ " + dsDisplayName(item.primitiveName), 12, "Regular", DS_MUTED), 240));
      card.appendChild(hexLbl);
      grid.appendChild(card);
    }
    frame.appendChild(grid);
  }

  if (payload.colorItems.length > 0) {
    frame.appendChild(dsSubLabel(guideText("tokens", currentLocale)));

    // Header
    const header = dsTableRow(true);
    dsAddCell(header, dsT(guideText("token", currentLocale), 9, "Medium", DS_MUTED), 320, false);
    dsAddCell(header, dsT(guideText("value", currentLocale), 9, "Medium", DS_MUTED), 180, false);
    dsAddCell(header, dsT(guideText("reference", currentLocale), 9, "Medium", DS_MUTED), 0, true);
    frame.appendChild(header);

    payload.colorItems.forEach((item, i) => {
      const swatch = figma.createRectangle();
      swatch.resize(12, 12);
      swatch.cornerRadius = 3;
      swatch.fills = [{ type: "SOLID", color: { r: item.value.r, g: item.value.g, b: item.value.b }, opacity: item.value.a }];

      const valRow = dsHStack("val", 8);
      valRow.counterAxisAlignItems = "CENTER";
      valRow.appendChild(swatch);
      valRow.appendChild(dsT(dsHex(item.value), 10, "Regular", DS_DARK));

      const cat = item.primitiveName ? "→ " + dsDisplayName(item.primitiveName) : item.name.split("/").slice(0, 2).join("/");

      const row = dsTableRow(false, i % 2 === 1);
      dsAddCell(row, dsT(dsDisplayName(item.name), 10, "Regular", DS_DARK), 320, false);
      dsAddCell(row, valRow, 180, false);
      dsAddCell(row, dsT(cat, 10, "Regular", DS_MUTED), 0, true);
      frame.appendChild(row);
    });
  }

  return frame;
}

// ── Typography frame ──────────────────────────────────────────────────────────

async function dsBuildTypography(payload: GenerateDesignSystemPayload): Promise<FrameNode> {
  const frame = dsSectionFrame(guideText("typography", currentLocale));
  dsSectionHeader(frame, guideText("fontsScale", currentLocale), guideText("typography", currentLocale));

  // Unique families
  const families = new Map<string, FontName>();
  for (const s of payload.textStyles) {
    if (!families.has(s.signature.fontName.family)) {
      families.set(s.signature.fontName.family, s.signature.fontName as FontName);
    }
  }

  if (families.size > 0) {
    frame.appendChild(dsSubLabel(guideText("families", currentLocale)));

    // 2-col grid of font cards
    const famGrid = figma.createFrame();
    famGrid.name = "families";
    famGrid.layoutMode = "HORIZONTAL";
    famGrid.primaryAxisSizingMode = "FIXED";
    famGrid.counterAxisSizingMode = "AUTO";
    famGrid.resize(DS_CW, 100);
    famGrid.itemSpacing = 20;
    famGrid.counterAxisSpacing = 20;
    famGrid.layoutWrap = "WRAP";
    famGrid.fills = [];

    const cardW = Math.floor((DS_CW - 20) / 2);

    for (const fn of families.values()) {
      let loaded = true;
      try { await host.loadFont(fn); } catch { loaded = false; guideMissingFonts.add(`${fn.family} / ${fn.style}`); }

      const card = dsVStack(fn.family, 10);
      card.paddingTop = card.paddingBottom = card.paddingLeft = card.paddingRight = 24;
      card.fills = [{ type: "SOLID", color: { r: 0.97, g: 0.98, b: 0.99 } }];
      card.cornerRadius = 8;
      card.strokes = [{ type: "SOLID", color: { r: 0.88, g: 0.92, b: 0.96 } }];
      card.strokeWeight = 1;
      card.counterAxisSizingMode = "FIXED";
      card.resize(cardW, 100);
      card.primaryAxisSizingMode = "AUTO";

      if (loaded) {
        const big = figma.createText();
        big.fontName = fn;
        big.fontSize = 36;
        big.characters = fn.family;
        big.fills = [{ type: "SOLID", color: DS_DARK }];
        dsWrap(big, cardW - 48);
        card.appendChild(big);
      } else {
        card.appendChild(dsWrap(dsT(fn.family, 28, "Bold", DS_DARK), cardW - 48));
      }
      card.appendChild(dsT(fn.style, 10, "Regular", DS_MUTED));
      famGrid.appendChild(card);
    }
    frame.appendChild(famGrid);
  }

  if (payload.textStyles.length > 0) {
    frame.appendChild(dsSubLabel(guideText("typeScale", currentLocale)));

    const SAMPLE_W = 200;
    const NAME_W   = 360;
    const SIZE_W   = 100;
    const WEIGHT_W = 140;

    const header = dsTableRow(true);
    dsAddCell(header, dsT(guideText("sample", currentLocale),     9, "Medium", DS_MUTED), SAMPLE_W, false);
    dsAddCell(header, dsT(guideText("name", currentLocale),        9, "Medium", DS_MUTED), NAME_W,   false);
    dsAddCell(header, dsT(guideText("size", currentLocale),     9, "Medium", DS_MUTED), SIZE_W,   false);
    dsAddCell(header, dsT(guideText("weight", currentLocale),        9, "Medium", DS_MUTED), WEIGHT_W, false);
    dsAddCell(header, dsT(guideText("lineHeight", currentLocale), 9, "Medium", DS_MUTED), 0,        true);
    frame.appendChild(header);

    for (let i = 0; i < payload.textStyles.length; i++) {
      const style = payload.textStyles[i];
      let loaded = true;
      try { await host.loadFont(style.signature.fontName as FontName); } catch { loaded = false; guideMissingFonts.add(`${style.signature.fontName.family} / ${style.signature.fontName.style}`); }

      const shortName = style.name.split("/").pop() || style.name;
      const clampedSz = Math.min(style.signature.fontSize, 48);
      const lhVal     = style.signature.lineHeight;
      const lhStr     = lhVal.unit === "AUTO" ? "auto"
        : `${lhVal.value ?? 0}${lhVal.unit === "PIXELS" ? "px" : "%"}`;

      let sample: TextNode;
      if (loaded) {
        sample = figma.createText();
        sample.fontName = style.signature.fontName as FontName;
        sample.fontSize = clampedSz;
        sample.characters = shortName;
        sample.fills = [{ type: "SOLID", color: DS_DARK }];
        sample.textAutoResize = "WIDTH_AND_HEIGHT";
      } else {
        sample = dsT(shortName, Math.min(clampedSz, 20), "Regular", DS_DARK);
      }

      const row = dsTableRow(false, i % 2 === 1);
      row.counterAxisAlignItems = "CENTER";
      dsAddCell(row, sample,                                                               SAMPLE_W, false);
      dsAddCell(row, dsT(style.name,                             12, "Regular", DS_DARK),  NAME_W,   false);
      dsAddCell(row, dsT(`${style.signature.fontSize}px`,        10, "Regular", DS_MUTED), SIZE_W,   false);
      dsAddCell(row, dsT(style.signature.fontName.style,         10, "Regular", DS_MUTED), WEIGHT_W, false);
      dsAddCell(row, dsT(lhStr,                                  10, "Regular", DS_MUTED), 0,        true);
      frame.appendChild(row);
    }
  }

  return frame;
}

// ── Scale & Effects frame ─────────────────────────────────────────────────────

function dsBuildScaleAndEffects(payload: GenerateDesignSystemPayload): FrameNode {
  const frame = dsSectionFrame(guideText("scalesEffects", currentLocale));
  dsSectionHeader(frame, guideText("scalesEffects", currentLocale), guideText("spacing", currentLocale));

  // Border radius — compact visual row
  const radii = payload.sizeItems
    .filter(s => s.category === "shape/radius")
    .sort((a, b) => a.value - b.value);

  if (radii.length > 0) {
    frame.appendChild(dsSubLabel(guideText("radius", currentLocale)));

    const row = dsHStack("radius-row", 24);
    row.primaryAxisSizingMode = "FIXED"; row.resize(DS_CW, 100); row.layoutWrap = "WRAP"; row.counterAxisSpacing = 24;
    row.counterAxisAlignItems = "MAX";

    for (const item of radii) {
      const card = dsVStack("r", 6);
      card.counterAxisSizingMode = "FIXED"; card.resize(240, 100);
      card.counterAxisAlignItems = "CENTER";
      const sz = Math.min(Math.max(item.value * 2 + 20, 24), 80);
      const rect = figma.createRectangle();
      rect.resize(sz, sz);
      rect.cornerRadius = item.value;
      rect.fills = [{ type: "SOLID", color: DS_TEAL, opacity: 0.12 }];
      rect.strokes = [{ type: "SOLID", color: DS_TEAL }];
      rect.strokeWeight = 1.5;
      const lbl = dsT(`${item.value}px`, 9, "Regular", DS_MUTED);
      lbl.textAutoResize = "WIDTH_AND_HEIGHT";
      card.appendChild(rect);
      card.appendChild(lbl);
      card.appendChild(dsWrap(dsT(item.name, 12, "Regular", DS_DARK), 240));
      if (item.primitiveName) card.appendChild(dsT("→ " + dsDisplayName(item.primitiveName), 12, "Regular", DS_MUTED));
      row.appendChild(card);
    }
    frame.appendChild(row);
  }

  // Spacing — compact chip grid (WRAP, sorted)
  const spacings = payload.sizeItems
    .filter(s => s.category.startsWith("layout/"))
    .sort((a, b) => a.value - b.value);

  if (spacings.length > 0) {
    frame.appendChild(dsSubLabel(guideText("spacing", currentLocale)));

    const chipGrid = figma.createFrame();
    chipGrid.name = "spacing-chips";
    chipGrid.layoutMode = "HORIZONTAL";
    chipGrid.primaryAxisSizingMode = "FIXED";
    chipGrid.counterAxisSizingMode = "AUTO";
    chipGrid.resize(DS_CW, 100);
    chipGrid.itemSpacing = 8;
    chipGrid.counterAxisSpacing = 8;
    chipGrid.layoutWrap = "WRAP";
    chipGrid.fills = [];

    const MAX_BAR = 80;
    const maxVal = Math.max(...spacings.map(s => s.value), 1);

    for (const item of spacings) {
      const chip = dsVStack("chip", 8);
      chip.counterAxisSizingMode = "FIXED"; chip.resize(300, 100);
      chip.paddingTop = chip.paddingBottom = 6;
      chip.paddingLeft = chip.paddingRight = 10;
      chip.counterAxisAlignItems = "CENTER";
      chip.fills = [{ type: "SOLID", color: { r: 0.96, g: 0.97, b: 0.98 } }];
      chip.cornerRadius = 6;

      const barW = Math.max(4, Math.round((item.value / maxVal) * MAX_BAR));
      const bar = figma.createRectangle();
      bar.resize(barW, 10);
      bar.cornerRadius = 2;
      bar.fills = [{ type: "SOLID", color: DS_TEAL }];

      chip.appendChild(bar);
      chip.appendChild(dsT(`${item.value}px`, 10, "Medium", DS_DARK));
      chip.appendChild(dsWrap(dsT(item.name + (item.primitiveName ? " → " + item.primitiveName : ""), 12, "Regular", DS_DARK), 280));
      chipGrid.appendChild(chip);
    }
    frame.appendChild(chipGrid);
  }

  // Effects — compact card grid (WRAP)
  if (payload.effectStyles.length > 0) {
    frame.appendChild(dsSubLabel(guideText("effects", currentLocale)));

    const fxGrid = figma.createFrame();
    fxGrid.name = "effects";
    fxGrid.layoutMode = "HORIZONTAL";
    fxGrid.primaryAxisSizingMode = "FIXED";
    fxGrid.counterAxisSizingMode = "AUTO";
    fxGrid.resize(DS_CW, 100);
    fxGrid.itemSpacing = 16;
    fxGrid.counterAxisSpacing = 16;
    fxGrid.layoutWrap = "WRAP";
    fxGrid.fills = [];

    for (const item of payload.effectStyles) {
      const card = dsVStack(item.name, 10);
      card.counterAxisSizingMode = "FIXED"; card.resize(272, 100);
      card.paddingTop = card.paddingBottom = card.paddingLeft = card.paddingRight = 16;
      card.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
      card.cornerRadius = 8;
      card.strokes = [{ type: "SOLID", color: { r: 0.9, g: 0.9, b: 0.9 } }];
      card.strokeWeight = 1;
      card.counterAxisAlignItems = "CENTER";

      const preview = figma.createRectangle();
      preview.resize(88, 88);
      preview.cornerRadius = 8;
      preview.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
      const fx = item.effects.map(buildEffectFromRecord).filter((e): e is Effect => e !== null);
      if (fx.length > 0) preview.effects = fx;

      const lbl = dsT(dsDisplayName(item.name), 12, "Medium", DS_DARK);
      lbl.textAutoResize = "WIDTH_AND_HEIGHT";
      card.appendChild(preview);
      card.appendChild(lbl);
      fxGrid.appendChild(card);
    }
    frame.appendChild(fxGrid);
  }

  return frame;
}

// ── DS helpers ────────────────────────────────────────────────────────────────

const DS_DARK:  RGB = { r: 0.05, g: 0.10, b: 0.20 };
const DS_MUTED: RGB = { r: 0.32, g: 0.38, b: 0.46 };
const DS_TEAL:  RGB = { r: 0.22, g: 0.55, b: 0.55 };
const DS_BLUE:  RGB = { r: 0.30, g: 0.55, b: 0.75 };

function dsSectionFrame(name: string): FrameNode {
  const f = figma.createFrame();
  f.name = name;
  f.layoutMode = "VERTICAL";
  f.primaryAxisSizingMode = "AUTO";
  f.counterAxisSizingMode = "FIXED";
  f.resize(DS_W, 100);
  f.paddingTop = f.paddingBottom = f.paddingLeft = f.paddingRight = DS_P;
  f.itemSpacing = 24;
  f.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
  return f;
}

function dsSectionHeader(frame: FrameNode, cat: string, title: string) {
  const div = figma.createRectangle();
  div.resize(DS_CW, 1);
  div.fills = [{ type: "SOLID", color: DS_BLUE, opacity: 0.35 }];
  frame.appendChild(div);

  const catNode = dsT(cat, 9, "Medium", DS_BLUE);
  catNode.letterSpacing = { unit: "PERCENT", value: 12 };
  frame.appendChild(catNode);

  frame.appendChild(dsT(title, 26, "Bold", DS_DARK));
}

function dsSubLabel(text: string): TextNode {
  const n = dsT(text.toUpperCase(), 9, "Medium", DS_TEAL);
  n.letterSpacing = { unit: "PERCENT", value: 8 };
  return n;
}

/** Vertical auto-layout frame */
function dsVStack(name: string, gap: number): FrameNode {
  const f = figma.createFrame();
  f.name = name;
  f.layoutMode = "VERTICAL";
  f.primaryAxisSizingMode = "AUTO";
  f.counterAxisSizingMode = "AUTO";
  f.itemSpacing = gap;
  f.fills = [];
  return f;
}

/** Horizontal auto-layout frame (AUTO width — for inner content only) */
function dsHStack(name: string, gap: number): FrameNode {
  const f = figma.createFrame();
  f.name = name;
  f.layoutMode = "HORIZONTAL";
  f.primaryAxisSizingMode = "AUTO";
  f.counterAxisSizingMode = "AUTO";
  f.itemSpacing = gap;
  f.fills = [];
  return f;
}

/** Table row — FIXED width = DS_CW, height AUTO */
function dsTableRow(isHeader: boolean, zebra = false): FrameNode {
  const row = figma.createFrame();
  row.name = "row";
  row.layoutMode = "HORIZONTAL";
  row.primaryAxisSizingMode = "FIXED";
  row.counterAxisSizingMode = "AUTO";
  row.resize(DS_CW, 100);
  row.paddingTop = row.paddingBottom = isHeader ? 8 : 11;
  row.paddingLeft = row.paddingRight = 12;
  row.itemSpacing = 0;
  row.fills = isHeader
    ? [{ type: "SOLID", color: { r: 0.95, g: 0.97, b: 0.99 } }]
    : zebra
    ? [{ type: "SOLID", color: { r: 0.987, g: 0.987, b: 0.987 } }]
    : [];
  if (isHeader) {
    row.strokes = [{ type: "SOLID", color: { r: 0.85, g: 0.91, b: 0.96 } }];
    row.strokeWeight = 1;
    row.strokeAlign = "OUTSIDE";
  }
  return row;
}

/**
 * Add a cell to a table row.
 * width=0 + grow=true → cell fills remaining space (last column).
 */
function dsAddCell(row: FrameNode, content: SceneNode, width: number, grow: boolean) {
  const cell = figma.createFrame();
  cell.name = "cell";
  cell.layoutMode = "HORIZONTAL";
  cell.counterAxisAlignItems = "CENTER";
  cell.fills = [];
  if (grow) {
    cell.layoutGrow = 1;
    cell.primaryAxisSizingMode = "FIXED";
    cell.counterAxisSizingMode = "AUTO";
    cell.resize(1, 10); // will be overridden by layoutGrow
  } else {
    cell.primaryAxisSizingMode = "FIXED";
    cell.counterAxisSizingMode = "AUTO";
    cell.resize(width, 10);
  }
  cell.itemSpacing = 0;
  if (content.type === "TEXT") { dsWrap(content, width > 0 ? Math.max(40, width - 16) : 480); content.layoutGrow = 1; }
  cell.clipsContent = false;
  cell.appendChild(content);
  row.appendChild(cell);
  cell.layoutSizingVertical = "HUG";
}

function dsT(content: string, size: number, weight: "Regular" | "Medium" | "Bold", color: RGB): TextNode {
  const t2 = figma.createText();
  t2.fontName = { family: "Inter", style: weight };
  t2.fontSize = Math.max(size, 12);
  t2.lineHeight = { unit: "PERCENT", value: 150 };
  t2.characters = content;
  t2.fills = [{ type: "SOLID", color }];
  return t2;
}

function dsHex(v: RgbaValue): string {
  const h = (n: number) => Math.round(n * 255).toString(16).padStart(2, "0");
  return v.a < 1
    ? `rgba(${Math.round(v.r * 255)},${Math.round(v.g * 255)},${Math.round(v.b * 255)},${Math.round(v.a * 100) / 100})`
    : `#${h(v.r)}${h(v.g)}${h(v.b)}`;
}

function buildEffectFromRecord(e: Record<string, unknown>): Effect | null {
  const type = e.type as string;
  if (type === "DROP_SHADOW" || type === "INNER_SHADOW") {
    return {
      type: type as "DROP_SHADOW" | "INNER_SHADOW",
      color: (e.color as RGBA) ?? { r: 0, g: 0, b: 0, a: 0.25 },
      offset: (e.offset as Vector) ?? { x: 0, y: 4 },
      radius: (e.radius as number) ?? 8,
      spread: (e.spread as number) ?? 0,
      visible: true,
      blendMode: "NORMAL"
    };
  }
  if (type === "LAYER_BLUR" || type === "BACKGROUND_BLUR") {
    return {
      type: type as "LAYER_BLUR" | "BACKGROUND_BLUR",
      radius: (e.radius as number) ?? 4,
      visible: true,
      blurType: "NORMAL" as const
    };
  }
  return null;
}

function dsWrap(node: TextNode, width: number): TextNode {
  node.textAutoResize = "HEIGHT";
  node.resize(width, Math.max(node.height, 18));
  return node;
}
