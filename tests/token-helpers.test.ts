import test from "node:test";
import assert from "node:assert/strict";
import { selectReviewedCandidates } from "../src/backend/operations";
import { reconcileReview, matchesSearch } from "../src/ui/review";
import { buildVariablePlan, resolveAliasValue, roleKey } from "../src/shared/variable-plan";
import { CLEANUP_PRESETS, detectPreset } from "../src/ui/presets";
import { auditToCsv, auditToMarkdown, buildAuditLines, buildAuditReport, consistencyScore } from "../src/ui/audit";
import { blend, contrastRatio, isLargeText, summarizeContrast, toHex } from "../src/shared/contrast";
import { renameForCategory, roleFromShape, roleOf, suggestRole, withRole } from "../src/shared/color-role";
import { applyNewVariableMeta, scopesFor, scopesForItem, webCodeSyntax } from "../src/shared/variable-meta";
import { migrateNamePrefix, colorPrimitiveName, colorScaleName, primitiveName, suggestedName, semanticContext, disambiguateTokenNames } from "../src/shared/naming";

import {
  type VariableKind,
  buildGridStepName,
  clusterColors,
  buildPaletteRootName,
  buildVariableLookupKey,
  ensureUniqueVariableName,
  generateGridScale,
  inferRole,
  inferState,
  normalizeNumber,
  rgbaToPaletteName,
  round,
  sanitizeVariableName,
  slugify,
  snapToScale,
} from "../src/shared/shared";
import {
  buildExportFilename,
  buildTokenTree,
  formatTokens,
  mapTokenType,
  serializeValue,
} from "../src/ui/export-tokens";

test("slugify removes accents and punctuation", () => {
  assert.equal(slugify("Botão Primário / CTA"), "botao-primario-cta");
});

test("sanitizeVariableName normalizes slashes", () => {
  assert.equal(sanitizeVariableName("\\color//action///primary/"), "color/action/primary");
});

test("normalizeNumber preserves decimal separator as token-safe", () => {
  assert.equal(normalizeNumber(12.5), "12-5");
});

test("round limits float precision", () => {
  assert.equal(round(1.23456), 1.235);
});

test("inferRole maps semantic keywords", () => {
  assert.equal(inferRole("button primary brand"), "primary");
  assert.equal(inferRole("state error destructive"), "danger");
  assert.equal(inferRole("plain container"), "neutral");
});

test("buildVariableLookupKey uses sanitized name", () => {
  assert.equal(buildVariableLookupKey("FLOAT", "/size//layout/gap/16/"), "FLOAT:size/layout/gap/16");
});

test("ensureUniqueVariableName keeps first free name", () => {
  const used = new Set<string>();
  assert.equal(ensureUniqueVariableName("color/action/primary", "COLOR", "color:1", used), "color/action/primary");
});

test("ensureUniqueVariableName disambiguates collisions deterministically", () => {
  const used = new Set<string>();
  const first = ensureUniqueVariableName("color/action/primary", "COLOR", "color:1", used);
  const second = ensureUniqueVariableName("color/action/primary", "COLOR", "color:2", used);

  assert.equal(first, "color/action/primary");
  assert.match(second, /^color\/action\/primary\/color-2/);
  assert.notEqual(buildVariableLookupKey("COLOR", first), buildVariableLookupKey("COLOR", second));
});

test("generateGridScale derives multiples of base unit within cap", () => {
  assert.deepEqual(generateGridScale(8), [8, 16, 24, 32, 48, 64, 80, 96, 128]);
});

test("generateGridScale caps lower for smaller base units", () => {
  const scale = generateGridScale(4);
  assert.ok(Math.max(...scale) <= 96);
  assert.deepEqual(scale, [4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96]);
});

test("generateGridScale scales cap up for larger base units", () => {
  const scale = generateGridScale(10);
  assert.deepEqual(scale, [10, 20, 30, 40, 60, 80, 100, 120, 160]);
});

test("generateGridScale uses custom steps when provided, ignoring baseUnit", () => {
  assert.deepEqual(generateGridScale(8, [5, 15, 15, 30]), [5, 15, 30]);
});

test("snapToScale finds nearest step", () => {
  assert.equal(snapToScale(17, [8, 16, 24, 32]), 16);
});

test("snapToScale ties resolve to the lower step", () => {
  assert.equal(snapToScale(12, [8, 16]), 8);
});

test("snapToScale clamps below range to the lowest step", () => {
  assert.equal(snapToScale(4, [8, 16]), 8);
});

test("snapToScale clamps above range to the highest step", () => {
  assert.equal(snapToScale(100, [8, 16]), 16);
});

test("snapToScale returns value unchanged when scale is empty", () => {
  assert.equal(snapToScale(8, []), 8);
});

test("buildGridStepName formats root spacing variable names", () => {
  assert.equal(buildGridStepName(16), "primitive/spacing/16");
  assert.equal(buildGridStepName(15.35), "primitive/spacing/15-35");
});

test("buildGridStepName collapses near-identical floats to the same key", () => {
  assert.equal(buildGridStepName(15.3500001), buildGridStepName(15.35));
});

test("buildPaletteRootName formats root color variable names", () => {
  assert.equal(buildPaletteRootName("blue-500"), "primitive/color/blue-500");
});

test("rgbaToPaletteName nests chromatic colors as family/shade", () => {
  assert.equal(rgbaToPaletteName(0, 0, 1, 1), "blue/500");
});

test("rgbaToPaletteName nests gray as its own family", () => {
  assert.equal(rgbaToPaletteName(0.5, 0.5, 0.5, 1), "gray/500");
});

test("rgbaToPaletteName keeps black as a flat single-value group", () => {
  assert.equal(rgbaToPaletteName(0, 0, 0, 1), "black");
});

test("rgbaToPaletteName keeps white as a flat single-value group", () => {
  assert.equal(rgbaToPaletteName(1, 1, 1, 1), "white");
});

test("rgbaToPaletteName treats faintly tinted neutrals as gray or white", () => {
  const hex = (h: number) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map(v => v / 255) as [number, number, number];
  assert.match(rgbaToPaletteName(...hex(0xe5e7eb), 1), /^gray\//);
  assert.match(rgbaToPaletteName(...hex(0x6b7280), 1), /^gray\//);
  assert.equal(rgbaToPaletteName(...hex(0xfffffe), 1), "white");
  assert.equal(rgbaToPaletteName(...hex(0xf9fafb), 1), "white");
  assert.match(rgbaToPaletteName(...hex(0x3b82f6), 1), /^blue\//);
});

test("rgbaToPaletteName attaches alpha suffix to the shade, not the family", () => {
  assert.equal(rgbaToPaletteName(0, 0, 1, 0.5), "blue/500-a50");
});

test("serializeValue exports color as hex when alpha is 1", () => {
  const value = serializeValue({
    name: "color/action/primary",
    type: "COLOR",
    category: "action/primary",
    description: "green",
    occurrences: 2,
    sources: ["Button"],
    value: { r: 0, g: 1, b: 0, a: 1 }
  });

  assert.equal(value, "#00ff00");
});

test("serializeValue exports color as rgba when alpha is partial", () => {
  const value = serializeValue({
    name: "color/overlay",
    type: "COLOR",
    category: "background/neutral",
    description: "overlay",
    occurrences: 2,
    sources: ["Modal"],
    value: { r: 1, g: 0, b: 0, a: 0.5 }
  });

  assert.equal(value, "rgba(255, 0, 0, 0.5)");
});

test("buildTokenTree nests tokens by variable path", () => {
  const tree = buildTokenTree([
    {
      name: "color/action/primary/base",
      type: "COLOR" as VariableKind,
      category: "action/primary",
      description: "base",
      occurrences: 3,
      sources: ["Button"],
      value: { r: 0, g: 1, b: 0, a: 1 }
    },
    {
      name: "size/layout/gap/16",
      type: "FLOAT" as VariableKind,
      category: "layout/gap",
      description: "16px",
      occurrences: 4,
      sources: ["Card"],
      value: 16
    }
  ]);

  assert.deepEqual(JSON.parse(JSON.stringify(tree)), {
    color: {
      palette: {
        green: {
          "500": {
            value: "#00ff00", type: "color", category: "palette",
            occurrences: 3, description: "base", sources: ["Button"],
            hiddenFromPublishing: true, codeSyntax: "var(--color-palette-green-500)"
          }
        }
      },
      action: {
        primary: {
          base: {
            value: "{color.palette.green.500}",
            type: "color",
            category: "action/primary",
            occurrences: 3,
            description: "base",
            sources: ["Button"],
            scopes: ["FRAME_FILL", "SHAPE_FILL"],
            codeSyntax: "var(--color-action-primary-base)"
          }
        }
      }
    },
    size: {
      layout: {
        gap: {
          "16": {
            value: 16,
            type: "number",
            category: "layout/gap",
            occurrences: 4,
            description: "16px",
            sources: ["Card"],
            scopes: ["GAP"],
            codeSyntax: "var(--size-layout-gap-16)"
          }
        }
      }
    }
  });
});

test("mapTokenType returns export token types", () => {
  assert.equal(mapTokenType("COLOR"), "color");
  assert.equal(mapTokenType("FLOAT"), "number");
  assert.equal(mapTokenType("STRING"), "string");
});

test("buildExportFilename normalizes collection name", () => {
  assert.equal(buildExportFilename("Design Tokens Base"), "design-tokens-base.tokens.json");
});

test("review filters candidates and respects an empty selection", () => {
  const candidates = [{ key: "a" }, { key: "b" }];
  assert.deepEqual(selectReviewedCandidates(candidates, [{ key: "b", name: "Renamed" }]), [{ key: "b" }]);
  assert.deepEqual(selectReviewedCandidates(candidates, []), []);
  assert.deepEqual(selectReviewedCandidates(candidates), candidates);
});

test("export rejects duplicate and prefix collisions in either order", () => {
  const token = (name: string) => ({ name, type: "FLOAT" as const, value: 8, category: "size", description: "", occurrences: 1, sources: [] });
  for (const names of [["size/gap", "size/gap"], ["size/gap", "size/gap/small"], ["size/gap/small", "size/gap"]]) {
    assert.throws(() => buildTokenTree(names.map(token)), /Conflicting token path/);
  }
});

test("export treats prototype property names as ordinary paths", () => {
  const tree = buildTokenTree([{ name: "__proto__/constructor", type: "FLOAT", value: 8, category: "size", description: "", occurrences: 1, sources: [] }]);
  assert.equal(Object.getPrototypeOf(tree), null);
  assert.equal((tree.__proto__.constructor as unknown as { value: number }).value, 8);
});

test("role and state match complete words and closest context", () => {
  assert.equal(inferRole("invalid"), "danger");
  assert.equal(inferState("inactive"), "disabled");
  assert.equal(inferRole("keyboard"), "neutral");
  assert.equal(semanticContext(["Primary Button", "Error label"]).role, "danger");
  assert.equal(semanticContext(["Active Button", "Disabled Icon"]).state, "disabled");
});

test("numeric primitives separate spacing, typography, radius and dimensions", () => {
  assert.equal(primitiveName("FLOAT", "layout/padding", 16), "primitive/spacing/16");
  assert.equal(primitiveName("FLOAT", "shape/radius", 16), "primitive/radius/16");
  assert.equal(primitiveName("FLOAT", "typography/font-size", 16), "primitive/typography/font-size/16");
  assert.equal(primitiveName("FLOAT", "icon/width", 16), "primitive/size/16");
});

test("palette names preserve exact colors within the same hue bucket", () => {
  assert.notEqual(primitiveName("COLOR", "text", {r:0,g:0,b:1,a:1}), primitiveName("COLOR", "text", {r:0,g:0.01,b:1,a:1}));
  assert.ok(rgbaToPaletteName(0.2, 0.2, 0.2, 1) > rgbaToPaletteName(0.8, 0.8, 0.8, 1));
});

test("semantic paths and collision suffixes remain stable after reorder", () => {
  assert.equal(suggestedName("semantic", "FLOAT", "layout/padding", 16, ["Button"]), "semantic/spacing/button/padding");
  const make = () => [{id:"a",name:"semantic/color/text/default"},{id:"b",name:"semantic/color/text/default"}];
  const first = disambiguateTokenNames(make());
  const second = disambiguateTokenNames(make().reverse()).reverse();
  assert.deepEqual(first, second);
});

test("semantic export shares roots while preserving distinct functions", () => {
  const base = {type:"FLOAT" as const, value:16, category:"layout/padding", description:"", occurrences:1, sources:[], primitiveName:"primitive/spacing/16"};
  const tree = JSON.parse(JSON.stringify(buildTokenTree([{...base,name:"semantic/spacing/button/padding"},{...base,name:"semantic/spacing/card/padding"}])));
  assert.equal(tree.primitive.spacing[16].value,16);
  assert.equal(tree.semantic.spacing.button.padding.value,"{primitive.spacing.16}");
  assert.equal(tree.semantic.spacing.card.padding.value,"{primitive.spacing.16}");
});

test("review preserves edits and inclusion while marking changed values", () => {
  const first = reconcileReview([{name:"primitive/spacing/16",value:16}], [], () => "binding");
  first[0].name="custom/padding"; first[0].include=false;
  const second=reconcileReview([{name:"primitive/spacing/24",value:24}],first,()=>"binding");
  assert.equal(second[0].name,"custom/padding");
  assert.equal(second[0].include,false);
  assert.equal(second[0].changed,true);
  assert.equal(reconcileReview([{name:"unique",value:1}],[],()=>"new")[0].include,true);
});

test("search matches group and source without changing inclusion", () => {
  assert.equal(matchesSearch({name:"primitive/spacing/16",sources:["Card > Header"]},"header"),true);
  assert.equal(matchesSearch({name:"primitive/radius/8"},"spacing"),false);
});

test("preflight classifies creates, unchanged values and updates", () => {
  const item=(name:string,value:number)=>({id:name,name,type:"FLOAT" as const,value,include:true});
  const plan=buildVariablePlan([item("a",16),item("b",24),item("c",8)],{},[{id:"a",name:"a",type:"FLOAT",value:16},{id:"b",name:"b",type:"FLOAT",value:16}],[]);
  assert.deepEqual(plan.map(entry=>entry.action),["reuse","update","create"]);
  assert.throws(()=>buildVariablePlan([item("bad",NaN)],{},[],[]),/Invalid/);
});

test("preflight detects all primitive and type conflicts before execution", () => {
  const items=[{id:"a",name:"semantic/spacing/button/gap",primitiveName:"primitive/spacing/16",category:"layout/gap",type:"FLOAT" as const,value:16,include:true},{id:"b",name:"semantic/spacing/card/gap",primitiveName:"primitive/spacing/24",category:"layout/gap",type:"FLOAT" as const,value:24,include:true}];
  assert.throws(()=>buildVariablePlan(items,{namingMode:"semantic"},[],[{id:"root",name:"primitive/spacing/24",type:"FLOAT",value:99}]),/Primitive conflicts/);
  assert.throws(()=>buildVariablePlan(items,{},[{id:"target",name:items[0].name,type:"COLOR",value:{}}],[]),/type conflict/);
});

test("alias resolution follows modes and detects cycles", () => {
  const root={id:"root",valuesByMode:{value:16}};
  const alias={id:"alias",valuesByMode:{dark:{type:"VARIABLE_ALIAS",id:"root"}}};
  const vars=new Map<string,{id:string;valuesByMode:Record<string,unknown>}>([[root.id,root],[alias.id,alias]]);
  assert.equal(resolveAliasValue(alias,vars,v=>v.id==='alias'?'dark':'value'),16);
  vars.set("root",{id:"root",valuesByMode:{value:{type:"VARIABLE_ALIAS",id:"alias"}}});
  assert.throws(()=>resolveAliasValue(alias,vars,v=>v.id==='alias'?'dark':'value'),/Cyclic/);
});

test("clusterColors merges near-identical colors into the most frequent one", () => {
  const c = (hex: number, a = 1) => ({ r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255, a });
  const entries = [
    { id: "a", value: c(0x1a1a1a), weight: 10 },
    { id: "b", value: c(0x1b1b1b), weight: 2 },
    { id: "c", value: c(0xff0000), weight: 5 },
    { id: "d", value: c(0x1a1a1a, 0.5), weight: 1 },
  ];
  assert.equal(clusterColors(entries, 0).size, 0);
  const merged = clusterColors(entries, 1);
  assert.deepEqual(merged.get("b"), c(0x1a1a1a));
  assert.equal(merged.has("a"), false);
  assert.equal(merged.has("c"), false);
  assert.equal(merged.has("d"), false);
});

test("variable plan aliases near-identical colors to one primitive when tolerance is set", () => {
  const c = (g: number) => ({ r: g / 255, g: g / 255, b: g / 255, a: 1 });
  const mk = (id: string, g: number, occurrences: number) => ({ id, name: "color/" + id, type: "COLOR" as const, value: c(g), include: true, category: "surface", occurrences, primitiveName: primitiveName("COLOR", "surface", c(g)) });
  const items = [mk("a", 26, 10), mk("b", 27, 2)];
  const off = buildVariablePlan(items, { colorAliasEnabled: true }, [], []);
  assert.notEqual(off[0].rootName, off[1].rootName);
  const on = buildVariablePlan(items, { colorTolerance: 1 }, [], []);
  assert.equal(on[1].rootName, on[0].rootName);
  assert.deepEqual(on[1].value, c(26));
});

test("formatTokens renders CSS variables, DTCG and Tailwind from one token tree", () => {
  const items = [
    { name: "primitive/color/blue/500", type: "COLOR" as const, category: "c", description: "", occurrences: 1, sources: [], value: { r: 0, g: 0, b: 1, a: 1 }, primitiveName: "primitive/color/blue/500" },
    { name: "color/action/primary", type: "COLOR" as const, category: "c", description: "", occurrences: 1, sources: [], value: { r: 0, g: 0, b: 1, a: 1 }, primitiveName: "primitive/color/blue/500" },
    { name: "primitive/spacing/16", type: "FLOAT" as const, category: "s", description: "", occurrences: 1, sources: [], value: 16, primitiveName: "primitive/spacing/16" },
    { name: "primitive/radius/8", type: "FLOAT" as const, category: "r", description: "", occurrences: 1, sources: [], value: 8, primitiveName: "primitive/radius/8" },
  ];
  const tree = buildTokenTree(items);
  const css = formatTokens(tree, "css");
  assert.match(css, /--primitive-color-blue-500: #0000ff;/);
  assert.match(css, /--color-action-primary: var\(--primitive-color-blue-500\);/);
  assert.match(css, /--primitive-spacing-16: 16px;/);
  const dtcg = JSON.parse(formatTokens(tree, "dtcg"));
  assert.equal(dtcg.color.action.primary.$value, "{primitive.color.blue.500}");
  assert.equal(dtcg.primitive.spacing["16"].$value, "16px");
  assert.equal(dtcg.primitive.spacing["16"].$type, "dimension");
  const tw = formatTokens(tree, "tailwind");
  assert.match(tw, /"blue-500": "#0000ff"/);
  assert.match(tw, /"16": "16px"/);
  assert.match(tw, /borderRadius/);
  assert.equal(JSON.parse(formatTokens(tree, "json", { total: 4 })).meta.total, 4);
});

test("buildAuditReport summarizes colors, font sizes, spacing and radii", () => {
  const c = (g: number) => ({ r: g / 255, g: g / 255, b: g / 255, a: 1 });
  const items = [
    { id: "c1", type: "COLOR" as const, category: "x", value: c(26), occurrences: 5 },
    { id: "c2", type: "COLOR" as const, category: "x", value: c(28), occurrences: 1 },
    { id: "c3", type: "COLOR" as const, category: "x", value: c(200), occurrences: 1 },
    { id: "f1", type: "FLOAT" as const, category: "typography/font-size", value: 14 },
    { id: "f2", type: "FLOAT" as const, category: "typography/font-size", value: 15 },
    { id: "s1", type: "FLOAT" as const, category: "layout/gap", value: 8 },
    { id: "s2", type: "FLOAT" as const, category: "layout/gap", value: 10 },
    { id: "r1", type: "FLOAT" as const, category: "shape/radius", value: 6 },
  ];
  const report = buildAuditReport(items);
  assert.equal(report.colors.unique, 3);
  assert.equal(report.colors.low, 0);
  assert.equal(report.colors.medium, 1);
  assert.deepEqual(report.fontSizes, { unique: 2, offScale: [15] });
  assert.deepEqual(report.spacing, { unique: 2, offGrid: [10] });
  assert.equal(report.radii.unique, 1);
});

test("consistency score, CSV and Markdown exports follow the report", () => {
  const empty = buildAuditReport([]);
  assert.equal(consistencyScore(empty), null);
  const c = (g: number) => ({ r: g / 255, g: g / 255, b: g / 255, a: 1 });
  const report = buildAuditReport([
    { id: "c1", type: "COLOR" as const, category: "x", value: c(26), occurrences: 5 },
    { id: "c2", type: "COLOR" as const, category: "x", value: c(28), occurrences: 1 },
    { id: "c3", type: "COLOR" as const, category: "x", value: c(200), occurrences: 1 },
    { id: "f1", type: "FLOAT" as const, category: "typography/font-size", value: 14 },
    { id: "f2", type: "FLOAT" as const, category: "typography/font-size", value: 15 },
    { id: "s1", type: "FLOAT" as const, category: "layout/gap", value: 8 },
    { id: "s2", type: "FLOAT" as const, category: "layout/gap", value: 10 },
  ]);
  assert.equal(consistencyScore(report), 56);
  const perfect = buildAuditReport([{ id: "s1", type: "FLOAT" as const, category: "layout/gap", value: 8 }]);
  assert.equal(consistencyScore(perfect), 100);
  const csv = auditToCsv(report, 56).split("\n");
  assert.equal(csv[0], "area,metric,value");
  assert.ok(csv.includes("summary,consistency_score,56"));
  assert.ok(csv.includes("font_sizes,off_scale_values,15"));
  assert.equal(auditToMarkdown("Report", ["a", "b"]), "# Report\n\n- a\n- b\n");
});

test("existing roots stored in single precision are not reported as conflicts", () => {
  const value = { r: 0.976, g: 0.98, b: 0.984, a: 1 };
  const stored = { r: Math.fround(0.976), g: Math.fround(0.98), b: Math.fround(0.984), a: 1 };
  const name = primitiveName("COLOR", "", value);
  const item = { id: "a", name: "color/card", type: "COLOR" as const, value, include: true, category: "", primitiveName: name };
  const plan = buildVariablePlan([item], { colorAliasEnabled: true }, [], [{ id: "root", name, type: "COLOR", value: stored }]);
  assert.equal(plan[0].rootName, name);
  assert.notEqual(stored.r, value.r);
  assert.throws(() => buildVariablePlan([item], { colorAliasEnabled: true }, [], [{ id: "root", name, type: "COLOR", value: { ...stored, r: 0.9 } }]));
});

test("buildAuditLines omits empty categories and empty lists", () => {
  const echo = (key: string, params?: Record<string, string | number>) => `${key}:${JSON.stringify(params ?? {})}`;
  const onlySpacing = buildAuditReport([{ id: "s1", type: "FLOAT" as const, category: "layout/gap", value: 8 }]);
  const lines = buildAuditLines(onlySpacing, consistencyScore(onlySpacing), 100, echo);
  assert.deepEqual(lines.map(l => l.split(":")[0]), ["audit_score", "audit_spacing"], "projected equals score, so it is skipped");
  const withProjection = buildAuditLines(onlySpacing, 60, 80, echo);
  assert.equal(withProjection[1].split(":")[0], "audit_score_projected");
  const plain = (key: string) => key === "audit_spacing" ? "Spacing: 1 unique; 0 are off ()." : key;
  assert.ok(buildAuditLines(onlySpacing, 100, null, plain).includes("Spacing: 1 unique; 0 are off."));
});

test("detectPreset recognizes presets and reports custom otherwise", () => {
  assert.equal(detectPreset(CLEANUP_PRESETS.cleanup), "cleanup");
  assert.equal(detectPreset(CLEANUP_PRESETS.aggressive), "aggressive");
  assert.equal(detectPreset({ ...CLEANUP_PRESETS.conservative, gridBaseUnit: "4" }), "conservative", "grid unit ignored when grid is off");
  assert.equal(detectPreset({ ...CLEANUP_PRESETS.cleanup, colorTolerance: "1" }), "custom");
});

test("variable plan snaps font sizes and radii to a standard scale and aliases the primitive", () => {
  const mk = (id: string, category: string, value: number) => ({ id, name: `size/${id}`, type: "FLOAT" as const, value, include: true, category, primitiveName: primitiveName("FLOAT", category, value) });
  const plan = buildVariablePlan([mk("a", "typography/font-size", 15), mk("b", "shape/radius", 7.5), mk("c", "layout/gap", 10)], { scaleSnap: true }, [], []);
  assert.equal(plan[0].value, 14);
  assert.equal(plan[0].rootName, "primitive/typography/font-size/14");
  assert.equal(plan[1].value, 8);
  assert.equal(plan[1].rootName, "primitive/radius/8");
  assert.equal(plan[2].value, 10, "spacing is untouched without a grid");
  const off = buildVariablePlan([mk("a", "typography/font-size", 15)], {}, [], []);
  assert.equal(off[0].value, 15);
});

test("variable plan links items to existing variables with the same value when matchExisting is on", () => {
  const blue = { r: 0.1, g: 0.2, b: 0.9, a: 1 };
  const item = { id: "a", name: "color/new", type: "COLOR" as const, value: blue, include: true, category: "x" };
  const num = { id: "n", name: "space/new", type: "FLOAT" as const, value: 16, include: true, category: "layout/gap" };
  const text = { id: "t", name: "text/new", type: "STRING" as const, value: "Hi", include: true, category: "x" };
  const library = [
    { id: "L1", name: "brand/primary", type: "COLOR", value: { ...blue } },
    { id: "L2", name: "space/4", type: "FLOAT", value: 16 },
    { id: "L3", name: "copy/hi", type: "STRING", value: "Hi" },
  ];
  const on = buildVariablePlan([item, num, text], { matchExisting: true }, [], [], library);
  assert.deepEqual([on[0].action, on[0].linkedName], ["link", "brand/primary"]);
  assert.deepEqual([on[1].action, on[1].linkedId], ["link", "L2"]);
  assert.equal(on[2].action, "create", "strings are never matched");
  const off = buildVariablePlan([item, num], {}, [], [], library);
  assert.equal(off[0].action, "create");
  const near = buildVariablePlan([{ ...item, value: { ...blue, b: 0.905 } }], { matchExisting: true, colorTolerance: 2 }, [], [], library);
  assert.equal(near[0].action, "link");
  const far = buildVariablePlan([{ ...item, value: { ...blue, b: 0.905 } }], { matchExisting: true }, [], [], library);
  assert.equal(far[0].action, "create", "without tolerance only identical colors match");
});

test("plan reuses variables created under the old blue/ name for tinted neutrals", () => {
  const color = { r: 0xe5 / 255, g: 0xe7 / 255, b: 0xeb / 255, a: 1 };
  const current = primitiveName("COLOR", "x", color);
  assert.match(current, /gray\//);
  const legacy = current.replace("/gray/", "/blue/");
  assert.notEqual(legacy, current);
  const item = { id: "a", name: current, type: "COLOR" as const, value: color, include: true, category: "x", primitiveName: current };
  const target = [{ id: "old", name: legacy, type: "COLOR", value: color }];
  const plan = buildVariablePlan([item], {}, target, []);
  assert.equal(plan[0].name, legacy);
  assert.equal(plan[0].action, "reuse");
  const edited = buildVariablePlan([{ ...item, name: "color/surface" }], {}, target, []);
  assert.equal(edited[0].name, "color/surface", "user-edited names are never remapped");
});

test("scopes follow how a token is used", () => {
  assert.deepEqual(scopesFor("COLOR", "text/error"), ["TEXT_FILL"]);
  assert.deepEqual(scopesFor("COLOR", "border/stroke"), ["STROKE_COLOR"]);
  assert.deepEqual(scopesFor("COLOR", "surface/card"), ["FRAME_FILL", "SHAPE_FILL"]);
  assert.deepEqual(scopesFor("COLOR", "icon"), ["SHAPE_FILL", "STROKE_COLOR"]);
  assert.deepEqual(scopesFor("FLOAT", "layout/gap"), ["GAP"]);
  assert.deepEqual(scopesFor("FLOAT", "layout/padding-left"), ["GAP"]);
  assert.deepEqual(scopesFor("FLOAT", "shape/radius"), ["CORNER_RADIUS"]);
  assert.deepEqual(scopesFor("FLOAT", "typography/font-size"), ["FONT_SIZE"]);
  assert.deepEqual(scopesFor("FLOAT", "typography/line-height"), ["LINE_HEIGHT"]);
  assert.deepEqual(scopesFor("FLOAT", "dimension/width"), ["WIDTH_HEIGHT"]);
  assert.deepEqual(scopesFor("STRING", "body"), ["TEXT_CONTENT"]);
});

test("code syntax is a CSS custom property reference", () => {
  assert.equal(webCodeSyntax("semantic/color/action/button/default"), "var(--semantic-color-action-button-default)");
  assert.equal(webCodeSyntax("primitive/color/gray-1a1a1a"), "var(--primitive-color-gray-1a1a1a)");
});

test("new primitives are hidden from publishing and new aliases get scopes; failures never throw", () => {
  const calls: string[] = [];
  const primitive: any = { name: "primitive/spacing/16", setVariableCodeSyntax: (p: string, v: string) => calls.push(p + v) };
  applyNewVariableMeta(primitive, { type: "FLOAT", category: "layout/gap", primitive: true });
  assert.equal(primitive.hiddenFromPublishing, true);
  assert.equal(primitive.scopes, undefined);
  assert.deepEqual(calls, ["WEBvar(--primitive-spacing-16)"]);
  const alias: any = { name: "semantic/spacing/button/gap" };
  applyNewVariableMeta(alias, { type: "FLOAT", category: "layout/gap" });
  assert.deepEqual(alias.scopes, ["GAP"]);
  assert.equal(alias.hiddenFromPublishing, undefined);
  const broken: any = { name: "x", set scopes(_v: unknown) { throw new Error("no"); }, setVariableCodeSyntax() { throw new Error("no"); } };
  assert.doesNotThrow(() => applyNewVariableMeta(broken, { type: "COLOR", category: "text" }));
});

test("scale style names primitives by step and keeps the hex only where two colors collide", () => {
  const blue = { r: 0.231, g: 0.51, b: 0.965, a: 1 };
  const item = (id: string, value: typeof blue) => ({ id, name: colorPrimitiveName(value), type: "COLOR" as VariableKind, value, include: true, category: "background", primitiveName: colorPrimitiveName(value), occurrences: 1 });
  const alone = buildVariablePlan([item("a", blue)], { namingMode: "primitive", primitiveStyle: "scale" }, [], []);
  assert.match(alone[0].name, /^primitive\/color\/blue\/\d00$/);
  assert.equal(alone[0].rootName, undefined);
  const near = { ...blue, r: 0.24 };
  const both = buildVariablePlan([item("a", blue), item("b", near)], { namingMode: "primitive", primitiveStyle: "scale" }, [], []);
  assert.equal(new Set(both.map(e => e.name)).size, 2);
  assert.ok(both.every(e => /-[0-9a-f]{6}/.test(e.name)), "colliding colors keep distinct hex names");
  const semantic = buildVariablePlan([{ ...item("a", blue), name: "semantic/color/action/button/default" }], { namingMode: "semantic", primitiveStyle: "scale" }, [], []);
  assert.match(semantic[0].rootName!, /^primitive\/color\/blue\/\d00$/);
  const value = buildVariablePlan([{ ...item("a", blue), name: "semantic/color/action/button/default" }], { namingMode: "semantic" }, [], []);
  assert.match(value[0].rootName!, /-[0-9a-f]{6}/, "default style is unchanged");
});

test("scale style does not reuse a primitive name that holds another value", () => {
  const blue = { r: 0.231, g: 0.51, b: 0.965, a: 1 };
  const other = { ...blue, r: 0.24 };
  const clean = colorScaleName(blue);
  const entry = { id: "a", name: "semantic/color/x", type: "COLOR" as VariableKind, value: other, include: true, category: "background", occurrences: 1 };
  const plan = buildVariablePlan([entry], { namingMode: "semantic", primitiveStyle: "scale" }, [], [{ id: "r1", name: clean, type: "COLOR", value: blue }]);
  assert.notEqual(plan[0].rootName, clean);
  assert.match(plan[0].rootName!, /-[0-9a-f]{6}/);
});

test("color role changes the category, keeps a tone and renames only generated names", () => {
  assert.equal(roleOf("action/button/danger"), "action");
  assert.equal(roleOf("something-else"), "background");
  assert.equal(withRole("background/danger", "text"), "text/danger");
  assert.equal(withRole("action/button", "border"), "border");
  assert.equal(withRole("text", "text"), "text");
  assert.equal(renameForCategory("semantic/color/background/default", "background", "text"), "semantic/color/text/default");
  assert.equal(renameForCategory("brand/my-own-name", "background", "text"), "brand/my-own-name");
  const kept = reconcileReview(
    [{ name: "semantic/color/background/default", value: 1, category: "background" }],
    [{ name: "semantic/color/text/default", suggestedName: "semantic/color/background/default", include: false, value: 1, roleEdited: true, category: "text" }],
    item => item.name.split("/").pop()!,
  );
  assert.equal(kept[0].category, "text");
  assert.equal(kept[0].name, "semantic/color/text/default");
  assert.equal(kept[0].include, false);
});

test("a layer's shape points to a role", () => {
  const shape = { type: "RECTANGLE", field: "fills" as const, width: 300, height: 200, childCount: 0, hasTextChild: false, isRoot: false };
  assert.equal(roleFromShape({ ...shape, field: "strokes" }), "border");
  assert.equal(roleFromShape({ ...shape, type: "TEXT" }), "text");
  assert.equal(roleFromShape({ ...shape, type: "VECTOR", width: 120, height: 120 }), "icon");
  assert.equal(roleFromShape({ ...shape, width: 24, height: 24 }), "icon");
  assert.equal(roleFromShape({ ...shape, isRoot: true, childCount: 4 }), "background");
  assert.equal(roleFromShape({ ...shape, width: 800, height: 600, childCount: 4 }), "background");
  assert.equal(roleFromShape({ ...shape, width: 160, height: 44, childCount: 1, hasTextChild: true }), "action");
  assert.equal(roleFromShape({ ...shape, childCount: 5 }), "surface");
  assert.equal(roleFromShape(shape), "background");
});

test("a suggestion needs a clear majority that differs from the current role", () => {
  assert.deepEqual(suggestRole({ text: 8, background: 2 }, "background"), { role: "text", share: 0.8, uses: 8 });
  assert.equal(suggestRole({ text: 5, background: 5 }, "background"), undefined, "no clear majority");
  assert.equal(suggestRole({ background: 9 }, "background/danger"), undefined, "already the current role");
  assert.equal(suggestRole(undefined, "text"), undefined);
});

test("a color used in several ways is scoped for each of them unless the user chose a role", () => {
  assert.deepEqual(scopesForItem({ type: "COLOR", category: "background", roleVotes: { background: 6 } }), ["FRAME_FILL", "SHAPE_FILL"]);
  const mixed = scopesForItem({ type: "COLOR", category: "background", roleVotes: { background: 6, text: 4 } });
  assert.ok(mixed.includes("FRAME_FILL") && mixed.includes("TEXT_FILL"));
  assert.ok(!scopesForItem({ type: "COLOR", category: "background", roleVotes: { background: 99, border: 1 } }).includes("STROKE_COLOR"), "a role under a tenth of the uses is ignored");
  assert.deepEqual(scopesForItem({ type: "COLOR", category: "text", roleEdited: true, roleVotes: { background: 6, text: 4 } }), ["TEXT_FILL"]);
  assert.deepEqual(scopesForItem({ type: "FLOAT", category: "layout/gap" }), ["GAP"]);
});

test("role keys ignore generated suffixes and the default state, never real words", () => {
  assert.equal(roleKey("semantic/color/text/default"), "semantic/color/text");
  assert.equal(roleKey("semantic/color/text"), "semantic/color/text");
  assert.equal(roleKey("semantic/color/text/default-k3j9x"), "semantic/color/text");
  assert.equal(roleKey("semantic/color/text/default-2"), "semantic/color/text");
  assert.equal(roleKey("semantic/color/action/button-primary"), "semantic/color/action/button-primary");
  assert.equal(roleKey("semantic/color/text/hover"), "semantic/color/text/hover");
});

test("a semantic token adopts the existing variable with the same role path and updates its value", () => {
  const color = (r: number) => ({ r, g: 0.2, b: 0.2, a: 1 });
  const item = (id: string, name: string, value: ReturnType<typeof color>) => ({ id, name, type: "COLOR" as VariableKind, value, include: true, category: "text", primitiveName: colorPrimitiveName(value), occurrences: 1 });
  const existing = [{ id: "v1", name: "semantic/color/text/default", type: "COLOR", value: color(0.9) }];
  const plan = buildVariablePlan([item("a", "semantic/color/text/default-k3j9x", color(0.1))], { namingMode: "semantic" }, existing, []);
  assert.equal(plan[0].name, "semantic/color/text/default");
  assert.equal(plan[0].matchedFrom, "semantic/color/text/default-k3j9x");
  assert.equal(plan[0].action, "update");
  const unchanged = buildVariablePlan([item("a", "semantic/color/text/default-k3j9x", color(0.9))], { namingMode: "semantic" }, existing, []);
  assert.equal(unchanged[0].action, "update", "aliasing a primitive still differs from a raw value");
});

test("role matching stays out of the way when it is ambiguous or not semantic", () => {
  const value = { r: 0.1, g: 0.2, b: 0.2, a: 1 };
  const item = (id: string, name: string) => ({ id, name, type: "COLOR" as VariableKind, value, include: true, category: "text", primitiveName: colorPrimitiveName(value), occurrences: 1 });
  const two = [{ id: "v1", name: "semantic/color/text/default-a1", type: "COLOR", value }, { id: "v2", name: "semantic/color/text/default-b2", type: "COLOR", value }];
  const ambiguousExisting = buildVariablePlan([item("a", "semantic/color/text/default-c3")], { namingMode: "semantic" }, two, []);
  assert.equal(ambiguousExisting[0].action, "create");
  assert.equal(ambiguousExisting[0].matchedFrom, undefined);
  const one = [{ id: "v1", name: "semantic/color/text/default", type: "COLOR", value }];
  const twoPlanned = buildVariablePlan([item("a", "semantic/color/text/default-a1"), item("b", "semantic/color/text/default-b2")], { namingMode: "semantic" }, one, []);
  assert.ok(twoPlanned.every(entry => entry.matchedFrom === undefined), "two new tokens cannot both take one variable");
  const primitive = buildVariablePlan([item("a", "semantic/color/text/default-a1")], { namingMode: "primitive" }, one, []);
  assert.equal(primitive[0].matchedFrom, undefined);
  const wrongType = buildVariablePlan([item("a", "semantic/color/text/default-a1")], { namingMode: "semantic" }, [{ id: "v1", name: "semantic/color/text/default", type: "FLOAT", value: 1 }], []);
  assert.equal(wrongType[0].matchedFrom, undefined);
});

test("contrast ratios follow WCAG and large text needs less", () => {
  const black = { r: 0, g: 0, b: 0, a: 1 }, white = { r: 1, g: 1, b: 1, a: 1 };
  assert.equal(Math.round(contrastRatio(black, white)), 21);
  const gray = { r: 0x77 / 255, g: 0x77 / 255, b: 0x77 / 255, a: 1 };
  assert.ok(contrastRatio(gray, white) < 4.5 && contrastRatio(gray, white) > 4.4, "#777 on white is just below AA");
  assert.equal(isLargeText(24, false), true);
  assert.equal(isLargeText(19, true), true);
  assert.equal(isLargeText(19, false), false);
  assert.equal(toHex({ r: 1, g: 0.5, b: 0, a: 1 }), "#FF8000");
  const half = blend({ r: 0, g: 0, b: 0, a: 0.5 }, white);
  assert.ok(Math.abs(half.r - 0.5) < 1e-9);
});

test("the contrast summary counts failing pairs and uses, sorts by use and reports the worst", () => {
  const gray = { r: 0.5, g: 0.5, b: 0.5, a: 1 }, white = { r: 1, g: 1, b: 1, a: 1 }, black = { r: 0, g: 0, b: 0, a: 1 };
  const summary = summarizeContrast({ skipped: 2, pairs: [
    { fg: black, bg: white, large: false, count: 10, sample: "ok" },
    { fg: gray, bg: white, large: false, count: 3, sample: "small" },
    { fg: gray, bg: white, large: true, count: 5, sample: "big" },
  ] })!;
  assert.equal(summary.pairs, 3);
  assert.equal(summary.failing, 1, "the same gray passes at large size (3:1)");
  assert.equal(summary.failingUses, 3);
  assert.equal(summary.uses, 18);
  assert.equal(summary.skipped, 2);
  assert.equal(summary.worst[0].sample, "small");
  assert.equal(summary.worst[0].required, 4.5);
  assert.equal(summarizeContrast(undefined), undefined);
});

test("contrast failures lower the score, appear in the lines and in the CSV", () => {
  const gray = { r: 0.6, g: 0.6, b: 0.6, a: 1 }, white = { r: 1, g: 1, b: 1, a: 1 };
  const withoutContrast = buildAuditReport([], 4, []);
  assert.equal(consistencyScore(withoutContrast), null);
  const report = buildAuditReport([], 4, [], { skipped: 1, pairs: [{ fg: gray, bg: white, large: false, count: 4, sample: "Card > Label" }] });
  assert.equal(consistencyScore(report), 0);
  const lines = buildAuditLines(report, 0, null, (key, params) => key + JSON.stringify(params ?? {}));
  assert.ok(lines.some(line => line.startsWith("audit_contrast{") && line.includes('"failing":1')));
  assert.ok(lines.some(line => line.startsWith("audit_contrast_worst") && line.includes("Card > Label")));
  assert.ok(lines.some(line => line.startsWith("audit_contrast_skipped")));
  assert.match(auditToCsv(report, 0), /contrast,failing_pairs,1/);
});

test("exports carry scopes, code syntax and primitive visibility; DTCG puts them in $extensions", () => {
  const color = { r: 0.1, g: 0.1, b: 0.1, a: 1 };
  const tree = buildTokenTree([
    { name: "semantic/color/text/default", primitiveName: "primitive/color/gray/900", type: "COLOR" as VariableKind, category: "text", description: "", occurrences: 2, sources: [], value: color },
  ]);
  const dtcg = JSON.parse(formatTokens(tree, "dtcg")) as any;
  const alias = dtcg.semantic.color.text.default, root = dtcg.primitive.color.gray["900"];
  assert.deepEqual(alias.$extensions, { "com.figma.scopes": ["TEXT_FILL"], "com.figma.codeSyntax": { WEB: "var(--semantic-color-text-default)" } });
  assert.deepEqual(root.$extensions, { "com.figma.hiddenFromPublishing": true, "com.figma.codeSyntax": { WEB: "var(--primitive-color-gray-900)" } });
  const border = JSON.parse(formatTokens(buildTokenTree([{ name: "semantic/color/border/default", primitiveName: "primitive/color/gray/300", type: "COLOR" as VariableKind, category: "border/stroke", description: "", occurrences: 1, sources: [], value: color }]), "dtcg")) as any;
  assert.deepEqual(border.semantic.color.border.default.$extensions["com.figma.scopes"], ["STROKE"], "STROKE_COLOR is written as Figma writes it");
  assert.equal(alias.$value, "{primitive.color.gray.900}");
  const json = JSON.parse(formatTokens(tree, "json")) as any;
  assert.deepEqual(json.tokens.semantic.color.text.default.scopes, ["TEXT_FILL"]);
  assert.equal(json.tokens.primitive.color.gray["900"].scopes, undefined);
  assert.doesNotMatch(formatTokens(tree, "css"), /scopes|hiddenFromPublishing/);
});

test("semantic numeric names do not repeat the purpose word", () => {
  assert.equal(suggestedName("semantic", "FLOAT", "typography/font-size", 14, ["Card"]), "semantic/typography/font-size/card");
  assert.equal(suggestedName("semantic", "FLOAT", "typography/line-height", 20, ["Button"]), "semantic/typography/line-height/button");
  assert.equal(suggestedName("semantic", "FLOAT", "shape/radius", 12, ["Button", "Primary"]), "semantic/radius/button/primary");
  assert.equal(suggestedName("semantic", "FLOAT", "layout/gap", 8, ["Card"]), "semantic/spacing/card/gap", "other purposes are unchanged");
});

test("review applies the default checkbox only to items that were not seen before", () => {
  const incoming = [{ name: "a", value: 1, type: "STRING" }, { name: "b", value: 2, type: "FLOAT" }];
  const first = reconcileReview(incoming, [], item => item.name, item => item.type !== "STRING");
  assert.deepEqual(first.map(i => i.include), [false, true]);
  const checked = first.map(i => (i.name === "a" ? { ...i, include: true } : i));
  const again = reconcileReview(incoming, checked, item => item.name, item => item.type !== "STRING");
  assert.deepEqual(again.map(i => i.include), [true, true], "a choice made by the user survives a rescan");
});

test("a color kept at 3 decimals needs no hash; only colors outside 8-bit do", () => {
  const rounded = { r: 0.949, g: 0.973, b: 0.961, a: 1 }; // #F2F8F5 after the scan's rounding
  assert.equal(colorPrimitiveName(rounded), "primitive/color/white-f2f8f5");
  const exact = { r: 242 / 255, g: 248 / 255, b: 245 / 255, a: 1 };
  assert.equal(colorPrimitiveName(exact), "primitive/color/white-f2f8f5");
  const float32 = { r: 0.9490000009536743, g: 0.9729999899864197, b: 0.9610000252723694, a: 1 };
  assert.equal(colorPrimitiveName(float32), "primitive/color/white-f2f8f5", "values read back from Figma match too");
  const wide = { r: 0.9495, g: 0.973, b: 0.961, a: 1 };
  assert.match(colorPrimitiveName(wide), /-[0-9a-z]{3,7}$/, "a color outside 8-bit keeps its hash");
  assert.match(colorPrimitiveName(rounded, false, true), /-[0-9a-z]{3,7}$/, "the earlier rule is still reproducible");
});

test("variables created with the earlier hashed name are reused instead of duplicated", () => {
  const value = { r: 0.949, g: 0.973, b: 0.961, a: 1 };
  const hashed = colorPrimitiveName(value, false, true);
  assert.notEqual(hashed, colorPrimitiveName(value));
  const item = { id: "a", name: colorPrimitiveName(value), type: "COLOR" as VariableKind, value, include: true, category: "text", occurrences: 1 };
  const direct = buildVariablePlan([item], { namingMode: "primitive" }, [{ id: "v1", name: hashed, type: "COLOR", value }], []);
  assert.equal(direct[0].name, hashed);
  assert.equal(direct[0].action, "reuse");
  const aliased = buildVariablePlan([{ ...item, name: "semantic/color/text/default", primitiveName: colorPrimitiveName(value) }], { namingMode: "semantic" }, [], [{ id: "r1", name: hashed, type: "COLOR", value }]);
  assert.equal(aliased[0].rootName, hashed, "an existing hashed primitive is the root");
});

test("colliding generated names get the hex or the number, not a hash", () => {
  const color = (id: string, r: number, a = 1) => ({ id, name: "semantic/color/text/default", type: "COLOR" as const, value: { r, g: 0.5, b: 0.5, a } });
  const colors = disambiguateTokenNames([color("a", 1), color("b", 0), color("c", 0, 0.5)]);
  assert.deepEqual(colors.map(i => i.name), ["semantic/color/text/default-ff8080", "semantic/color/text/default-008080", "semantic/color/text/default-008080-a50"]);
  const size = (id: string, value: number) => ({ id, name: "semantic/spacing/card/padding", type: "FLOAT" as const, value });
  assert.deepEqual(disambiguateTokenNames([size("a", 16), size("b", 12.5)]).map(i => i.name), ["semantic/spacing/card/padding-16", "semantic/spacing/card/padding-12-5"]);
  const text = disambiguateTokenNames([{ id: "x", name: "semantic/content/card/text", type: "STRING" as const, value: "Hola" }, { id: "y", name: "semantic/content/card/text", type: "STRING" as const, value: "Adios" }]);
  assert.match(text[0].name, /^semantic\/content\/card\/text-[a-z0-9]+$/, "strings keep a hash");
  assert.notEqual(text[0].name, text[1].name);
  const tied = disambiguateTokenNames([size("z", 16), size("y", 16), size("x", 8)]);
  assert.equal(new Set(tied.map(i => i.name)).size, 3, "equal values are numbered");
  assert.equal(tied.find(i => i.id === "y")!.name, "semantic/spacing/card/padding-16");
  assert.equal(tied.find(i => i.id === "z")!.name, "semantic/spacing/card/padding-16-2");
  const reversed = disambiguateTokenNames([size("x", 8), size("y", 16), size("z", 16)]);
  assert.equal(reversed.find(i => i.id === "z")!.name, "semantic/spacing/card/padding-16-2", "the order of the input does not matter");
});

test("role keys also ignore value suffixes", () => {
  assert.equal(roleKey("semantic/color/text/default-9ebcb0"), "semantic/color/text");
  assert.equal(roleKey("semantic/color/text/default-9ebcb0-a50"), "semantic/color/text");
  assert.equal(roleKey("semantic/color/text/default-abcdef"), "semantic/color/text");
  assert.equal(roleKey("semantic/spacing/card/padding-16"), "semantic/spacing/card/padding");
  assert.equal(roleKey("semantic/spacing/card/padding-12-5"), "semantic/spacing/card/padding");
  assert.equal(roleKey("semantic/color/action/button-primary"), "semantic/color/action/button-primary");
});

test("a description is set on a new variable and capped", () => {
  const variable: any = { name: "x" };
  applyNewVariableMeta(variable, { type: "FLOAT", category: "layout/gap", description: "a".repeat(400) });
  assert.equal(variable.description.length, 300);
  const none: any = { name: "y" };
  applyNewVariableMeta(none, { type: "FLOAT", category: "layout/gap" });
  assert.equal(none.description, undefined);
});

test("hand-edited names follow the naming style, generated names are regenerated", () => {
  assert.equal(migrateNamePrefix("semantic/color/brand/default", "primitive"), "primitive/color/brand/default");
  assert.equal(migrateNamePrefix("primitive/color/brand", "semantic"), "semantic/color/brand");
  assert.equal(migrateNamePrefix("brand/color", "semantic"), "brand/color", "names outside both styles are kept");
  const prev = [{ name: "semantic/color/brand/default", suggestedName: "semantic/color/text/default", value: 1, include: true }, { name: "semantic/size/a", suggestedName: "semantic/size/a", value: 2, include: true }];
  const incoming = [{ name: "primitive/color/gray/900", value: 1 }, { name: "primitive/size/16", value: 2 }];
  const keys = ["k1", "k2"]; let i = 0;
  const out = reconcileReview(incoming, prev.map((p, n) => ({ ...p, key: keys[n] })) as any, () => keys[i++ % 2], undefined, name => migrateNamePrefix(name, "primitive"));
  assert.deepEqual(out.map(o => o.name), ["primitive/color/brand/default", "primitive/size/16"]);
});
