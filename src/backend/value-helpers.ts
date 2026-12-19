import { normalizeNumber, round, type VariableKind } from "../shared/shared";

export type RgbaValue = { r: number; g: number; b: number; a: number };

/** Small value helpers and type guards shared by the plugin backend. */
export function rgbaFromPaint(paint: SolidPaint): RgbaValue {
  return {
    r: round(paint.color.r),
    g: round(paint.color.g),
    b: round(paint.color.b),
    a: round(paint.opacity ?? 1)
  };
}

export function solidPaintFromRgba(value: RgbaValue): SolidPaint {
  return {
    type: "SOLID",
    color: {
      r: value.r,
      g: value.g,
      b: value.b
    },
    opacity: value.a
  };
}

export function rgbaLabel(value: RgbaValue) {
  return `rgba(${Math.round(value.r * 255)}, ${Math.round(value.g * 255)}, ${Math.round(value.b * 255)}, ${value.a})`;
}

export function rgbaKey(value: RgbaValue) {
  return `${round(value.r)}:${round(value.g)}:${round(value.b)}:${round(value.a)}`;
}

export function numberKey(value: number) {
  return normalizeNumber(round(value));
}

export function stringKey(value: string) {
  return value.trim().toLowerCase();
}


export function isRgbaValue(value: VariableValue): value is RgbaValue {
  return (
    typeof value === "object" &&
    value !== null &&
    "r" in value &&
    "g" in value &&
    "b" in value &&
    "a" in value &&
    typeof value.r === "number" &&
    typeof value.g === "number" &&
    typeof value.b === "number" &&
    typeof value.a === "number"
  );
}

export function hasEffectOffset(effect: Effect): effect is Effect & { offset: Vector } {
  return typeof effect === "object" && effect !== null && "offset" in effect && !!effect.offset;
}

export function isSupportedVariableKind(type: VariableResolvedDataType): type is VariableKind {
  return type === "COLOR" || type === "FLOAT" || type === "STRING";
}

export function hasUniformCornerRadius(node: SceneNode): node is SceneNode & CornerMixin {
  return (
    "topLeftRadius" in node &&
    "topRightRadius" in node &&
    "bottomLeftRadius" in node &&
    "bottomRightRadius" in node &&
    typeof node.topLeftRadius === "number" &&
    typeof node.topRightRadius === "number" &&
    typeof node.bottomLeftRadius === "number" &&
    typeof node.bottomRightRadius === "number" &&
    node.topLeftRadius === node.topRightRadius &&
    node.topLeftRadius === node.bottomLeftRadius &&
    node.topLeftRadius === node.bottomRightRadius
  );
}

