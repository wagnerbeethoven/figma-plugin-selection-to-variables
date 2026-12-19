import { numericPurpose, primitiveName, type NamingMode } from "../shared/naming";
import { buildGridStepName, COMMON_FONT_SIZES, COMMON_RADII, generateGridScale, snapToScale, type GridConfig, type SnapMode } from "../shared/shared";
import { parseCustomSteps } from "./ui-format";
import { primitiveStyleEl, colorAliasEnabledEl, colorToleranceEl, gridBaseUnitSelectEl, gridCustomStepsEl, gridEnabledEl, gridSnapModeSelectEl, matchExistingEl, namingModeEl, scaleSnapEl, type UiItem } from "./ui-context";

/** Readers for the cleanup options currently chosen in the UI, and the values they imply. */
export function getGridConfig(): GridConfig {
  const snapMode = (gridSnapModeSelectEl.value === "exact" ? "exact" : "grid") as SnapMode;
  const isCustomBase = gridBaseUnitSelectEl.value === "__custom__";
  const customSteps = isCustomBase ? parseCustomSteps(gridCustomStepsEl.value) : undefined;
  const baseUnit = isCustomBase ? 8 : Number(gridBaseUnitSelectEl.value) || 8;
  return {
    enabled: gridEnabledEl.checked,
    snapMode,
    baseUnit,
    customSteps: customSteps && customSteps.length > 0 ? customSteps : undefined,
  };
}

export function getColorTolerance(): number {
  return Number(colorToleranceEl.value) || 0;
}

export function getColorAliasEnabled(): boolean {
  return colorAliasEnabledEl.checked;
}

export /** The cleanup options currently chosen in the UI; one source for the guide, the preview and the creation request. */
function getPlanOptions() {
  return {
    namingMode: namingModeEl.value as NamingMode,
    gridConfig: getGridConfig(),
    colorAliasEnabled: getColorAliasEnabled(),
    colorTolerance: getColorTolerance(),
    scaleSnap: scaleSnapEl.checked,
    matchExisting: matchExistingEl.checked,
    primitiveStyle: (primitiveStyleEl.value === "scale" ? "scale" : "value") as "scale" | "value",
  };
}

export /** Value an item will have after the current grid and scale-snap settings are applied. */
function snappedValue(item: UiItem): UiItem["value"] {
  if (item.type !== "FLOAT") return item.value;
  const purpose = numericPurpose(item.category);
  let value: UiItem["value"] = item.value;
  const config = getGridConfig();
  if (purpose === "spacing" && config.enabled) {
    value = config.snapMode === "exact" ? Number(item.value) : snapToScale(Number(item.value), generateGridScale(config.baseUnit, config.customSteps));
  }
  if (scaleSnapEl.checked && (purpose === "radius" || purpose === "typography/font-size")) {
    value = snapToScale(Number(item.value), purpose === "radius" ? COMMON_RADII : COMMON_FONT_SIZES);
  }
  return value;
}

export function computeAliasPreview(item: UiItem): string | null {
  if (item.type === "FLOAT" && numericPurpose(item.category) === "spacing" && getGridConfig().enabled) {
    const config = getGridConfig();
    const step = config.snapMode === "exact" ? Number(item.value) : snapToScale(Number(item.value), generateGridScale(config.baseUnit, config.customSteps));
    return buildGridStepName(step);
  }
  if (item.type === "FLOAT" && scaleSnapEl.checked) {
    const purpose = numericPurpose(item.category);
    if (purpose === "radius" || purpose === "typography/font-size") {
      return primitiveName("FLOAT", item.category, snapToScale(Number(item.value), purpose === "radius" ? COMMON_RADII : COMMON_FONT_SIZES));
    }
  }
  if (namingModeEl.value === "semantic" || (item.type === "COLOR" && getColorAliasEnabled())) return item.primitiveName;
  return null;
}
