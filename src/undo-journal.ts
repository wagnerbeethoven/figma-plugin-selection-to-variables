/** Records the pre-application state of layers so the last "apply" can be undone. Created variables and styles are kept. */

const SCALAR_FIELDS = [
  "cornerRadius", "topLeftRadius", "topRightRadius", "bottomLeftRadius", "bottomRightRadius",
  "itemSpacing", "counterAxisSpacing", "paddingLeft", "paddingRight", "paddingTop", "paddingBottom", "strokeWeight",
] as const;

type TextSegment = { start: number; end: number; textStyleId: string; fontSize: number; lineHeight: LineHeight; fontName: FontName };

type Snapshot = {
  id: string;
  fills?: Paint[];
  strokes?: Paint[];
  fillStyleId?: string;
  strokeStyleId?: string;
  effectStyleId?: string;
  effects?: Effect[];
  scalars: Array<{ field: string; value: number; boundId?: string }>;
  size?: { width: number; height: number; widthBound?: string; heightBound?: string };
  segments?: TextSegment[];
};

const snapshots = new Map<string, Snapshot>();

export function beginJournal() { snapshots.clear(); }
export function journalSize(): number { return snapshots.size; }

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

function boundId(node: SceneNode, field: string): string | undefined {
  const bound = (node as unknown as { boundVariables?: Record<string, { id?: string } | Array<{ id?: string }>> }).boundVariables?.[field];
  const entry = Array.isArray(bound) ? bound[0] : bound;
  return entry?.id;
}

/** Call before the first mutation of a node in one application. Safe to call repeatedly; only the first call records. */
export function journalNode(node: SceneNode) {
  if (snapshots.has(node.id)) return;
  const snap: Snapshot = { id: node.id, scalars: [] };
  try {
    const n = node as unknown as Record<string, unknown>;
    if (Array.isArray(n.fills)) snap.fills = clone(n.fills as Paint[]);
    if (Array.isArray(n.strokes)) snap.strokes = clone(n.strokes as Paint[]);
    if (typeof n.fillStyleId === "string") snap.fillStyleId = n.fillStyleId;
    if (typeof n.strokeStyleId === "string") snap.strokeStyleId = n.strokeStyleId;
    if (typeof n.effectStyleId === "string") snap.effectStyleId = n.effectStyleId;
    if (Array.isArray(n.effects)) snap.effects = clone(n.effects as Effect[]);
    for (const field of SCALAR_FIELDS) {
      if (typeof n[field] === "number") snap.scalars.push({ field, value: n[field] as number, boundId: boundId(node, field) });
    }
    if (typeof n.width === "number" && typeof n.height === "number") {
      snap.size = { width: n.width, height: n.height, widthBound: boundId(node, "width"), heightBound: boundId(node, "height") };
    }
    if (node.type === "TEXT" && node.characters.length) {
      snap.segments = node.getStyledTextSegments(["textStyleId", "fontSize", "lineHeight", "fontName"]).map(s => ({
        start: s.start, end: s.end, textStyleId: s.textStyleId, fontSize: s.fontSize, lineHeight: clone(s.lineHeight), fontName: clone(s.fontName),
      }));
    }
  } catch { /* partial snapshots are still useful */ }
  snapshots.set(node.id, snap);
}

async function restoreNode(snap: Snapshot): Promise<"ok" | "partial" | "missing"> {
  const node = await figma.getNodeByIdAsync(snap.id) as SceneNode | null;
  if (!node || node.removed) return "missing";
  let partial = false;
  const n = node as unknown as Record<string, any>;
  if (snap.fillStyleId !== undefined && "setFillStyleIdAsync" in node) await n.setFillStyleIdAsync(snap.fillStyleId);
  if (snap.strokeStyleId !== undefined && "setStrokeStyleIdAsync" in node) await n.setStrokeStyleIdAsync(snap.strokeStyleId);
  if (snap.effectStyleId !== undefined && "setEffectStyleIdAsync" in node) await n.setEffectStyleIdAsync(snap.effectStyleId);
  if (snap.fills) n.fills = snap.fills;
  if (snap.strokes) n.strokes = snap.strokes;
  if (snap.effects) n.effects = snap.effects;
  for (const { field, value, boundId: id } of snap.scalars) {
    try { n.setBoundVariable(field, null); n[field] = value; } catch { /* field not settable on this node */ }
    if (id) {
      try { const v = await figma.variables.getVariableByIdAsync(id); if (v) n.setBoundVariable(field, v); } catch { /* ignore */ }
    }
  }
  if (snap.size) {
    try { n.setBoundVariable("width", null); n.setBoundVariable("height", null); n.resize(snap.size.width, snap.size.height); } catch { /* ignore */ }
    for (const [field, id] of [["width", snap.size.widthBound], ["height", snap.size.heightBound]] as const) {
      if (!id) continue;
      try { const v = await figma.variables.getVariableByIdAsync(id); if (v) n.setBoundVariable(field, v); } catch { /* ignore */ }
    }
  }
  if (snap.segments && node.type === "TEXT") {
    for (const seg of snap.segments) {
      try {
        await figma.loadFontAsync(seg.fontName);
        for (const field of ["fontSize", "lineHeight"] as const) node.setRangeBoundVariable(seg.start, seg.end, field, null as unknown as Variable);
        node.setRangeFontSize(seg.start, seg.end, seg.fontSize);
        node.setRangeLineHeight(seg.start, seg.end, seg.lineHeight);
        if (seg.textStyleId) await node.setRangeTextStyleIdAsync(seg.start, seg.end, seg.textStyleId);
      } catch { partial = true; /* font unavailable or segment changed */ }
    }
  }
  // Verify what can be compared cheaply; anything that did not come back is reported, not hidden.
  if (snap.fills && JSON.stringify(n.fills) !== JSON.stringify(snap.fills)) partial = true;
  if (snap.strokes && JSON.stringify(n.strokes) !== JSON.stringify(snap.strokes)) partial = true;
  for (const { field, value } of snap.scalars) if (typeof n[field] === "number" && Math.abs(n[field] - value) > 0.001) partial = true;
  return partial ? "partial" : "ok";
}

/** Restores every journaled node. Returns counts; clears the journal. */
export async function undoJournal(): Promise<{ restored: number; partial: number; skipped: number }> {
  let restored = 0, partial = 0, skipped = 0;
  for (const snap of snapshots.values()) {
    try {
      const result = await restoreNode(snap);
      if (result === "ok") restored++; else if (result === "partial") partial++; else skipped++;
    } catch { skipped++; }
  }
  snapshots.clear();
  return { restored, partial, skipped };
}
