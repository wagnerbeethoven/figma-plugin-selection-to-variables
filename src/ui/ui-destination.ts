import { SUPPORTED_LOCALES, t } from "../shared/i18n";
import { type NamingMode } from "../shared/naming";
import { type SnapMode } from "../shared/shared";
import { scheduleImpactPreview, sendPluginMessage } from "./ui-actions";
import { advancedOptionsEl, autoScanSelectionEl, collectionSelectEl, colorAliasEnabledEl, colorToleranceEl, gridBaseUnitFieldEl, gridBaseUnitSelectEl, gridConfigRowEl, gridCustomStepsEl, gridEnabledEl, gridSnapModeSelectEl, matchExistingEl, modeSelectEl, namingHelpEl, namingModeEl, newCollectionNameEl, newModeNameEl, primitiveStyleEl, repeatedOnlyEl, scaleSnapEl, state, type UiPrefs } from "./ui-context";
import { setLocale } from "./ui-locale";
import { syncPresetSelect, syncSegments } from "./ui-presets";

export function syncNamingOptions() {
  const semantic = namingModeEl.value === "semantic";
  colorAliasEnabledEl.disabled = semantic;
  namingHelpEl.textContent = t(semantic ? "naming_semantic_help" : "naming_primitive_help", state.locale);
}
/** Naming style of the scan whose results are on screen; a change between scans migrates hand-edited names. */

export function persistPrefs() {
  scheduleImpactPreview();
  sendPluginMessage({
    type: "save-prefs",
    prefs: {
      collectionName: getCollectionName(),
      modeName: getModeName(),
      repeatedOnly: repeatedOnlyEl.checked,
      autoScanSelection: autoScanSelectionEl.checked,
      locale: state.locale,
      namingMode: namingModeEl.value as NamingMode,
      gridEnabled: gridEnabledEl.checked,
      gridSnapMode: (gridSnapModeSelectEl.value === "exact" ? "exact" : "grid") as SnapMode,
      gridBaseUnit: gridBaseUnitSelectEl.value,
      gridCustomSteps: gridCustomStepsEl.value,
      colorAliasEnabled: colorAliasEnabledEl.checked,
      colorTolerance: colorToleranceEl.value,
      scaleSnap: scaleSnapEl.checked,
      matchExisting: matchExistingEl.checked,
      primitiveStyle: primitiveStyleEl.value
    } as UiPrefs
  });
}

export function applyPrefs(prefs: Partial<UiPrefs>) {
  if (prefs.namingMode === "primitive" || prefs.namingMode === "semantic") namingModeEl.value = prefs.namingMode;
  syncNamingOptions();
  if (typeof prefs.repeatedOnly === "boolean") repeatedOnlyEl.checked = prefs.repeatedOnly;
  if (typeof prefs.autoScanSelection === "boolean") autoScanSelectionEl.checked = prefs.autoScanSelection;
  if (typeof prefs.gridEnabled === "boolean") gridEnabledEl.checked = prefs.gridEnabled;
  if (prefs.gridSnapMode === "grid" || prefs.gridSnapMode === "exact") gridSnapModeSelectEl.value = prefs.gridSnapMode;
  if (typeof prefs.gridBaseUnit === "string") gridBaseUnitSelectEl.value = prefs.gridBaseUnit;
  if (typeof prefs.gridCustomSteps === "string") gridCustomStepsEl.value = prefs.gridCustomSteps;
  if (typeof prefs.colorAliasEnabled === "boolean") colorAliasEnabledEl.checked = prefs.colorAliasEnabled;
  if (typeof prefs.matchExisting === "boolean") matchExistingEl.checked = prefs.matchExisting;
  if (typeof prefs.scaleSnap === "boolean") scaleSnapEl.checked = prefs.scaleSnap;
  if (prefs.primitiveStyle === "scale" || prefs.primitiveStyle === "value") primitiveStyleEl.value = prefs.primitiveStyle;
  if (typeof prefs.colorTolerance === "string" && Array.from(colorToleranceEl.options).some(o => o.value === prefs.colorTolerance)) colorToleranceEl.value = prefs.colorTolerance;
  syncPresetSelect();
  syncSegments();
  // Keep Advanced closed by default, but open it when a saved choice is active so it is never hidden.
  if (matchExistingEl.checked || scaleSnapEl.checked || gridEnabledEl.checked || colorAliasEnabledEl.checked || primitiveStyleEl.value === "scale" || Number(colorToleranceEl.value) > 0) advancedOptionsEl.open = true;
  updateGridConfigVisibility();
  updateGridBaseUnitVisibility();
  updateGridCustomStepsVisibility();
  if (prefs.locale && SUPPORTED_LOCALES.includes(prefs.locale)) {
    setLocale(prefs.locale);
  }
}

export function renderCollectionOptions() {
  const currentCollection = getCollectionName();
  collectionSelectEl.innerHTML = "";

  for (const collection of state.collections) {
    const option = document.createElement("option");
    option.value = collection.name;
    option.textContent = collection.name;
    collectionSelectEl.appendChild(option);
  }

  const newOption = document.createElement("option");
  newOption.value = "__new__";
  newOption.textContent = t("option_new_collection", state.locale);
  collectionSelectEl.appendChild(newOption);

  applyCollectionPref(currentCollection || newCollectionNameEl.value || "Selection Variables");
  renderModeOptions();
}

export function renderModeOptions() {
  const currentMode = getModeName();
  const selectedCollection = state.collections.find((entry) => entry.name === collectionSelectEl.value);
  modeSelectEl.innerHTML = "";

  for (const mode of selectedCollection?.modes ?? []) {
    const option = document.createElement("option");
    option.value = mode;
    option.textContent = mode;
    modeSelectEl.appendChild(option);
  }

  const newOption = document.createElement("option");
  newOption.value = "__new__";
  newOption.textContent = t("option_new_mode", state.locale);
  modeSelectEl.appendChild(newOption);

  applyModePref(currentMode || newModeNameEl.value || "Base");
}

export function applyCollectionPref(value: string) {
  const existing = state.collections.some((entry) => entry.name === value);
  if (existing) {
    collectionSelectEl.value = value;
  } else {
    collectionSelectEl.value = "__new__";
    newCollectionNameEl.value = value || "Selection Variables";
  }
  updateCollectionVisibility();
}

export function applyModePref(value: string) {
  const selectedCollection = state.collections.find((entry) => entry.name === collectionSelectEl.value);
  const existing = selectedCollection?.modes.includes(value);
  if (existing) {
    modeSelectEl.value = value;
  } else {
    modeSelectEl.value = "__new__";
    newModeNameEl.value = value || "Base";
  }
  updateModeVisibility();
}

export function updateCollectionVisibility() {
  newCollectionNameEl.classList.toggle("hidden", collectionSelectEl.value !== "__new__");
}

export function updateModeVisibility() {
  newModeNameEl.classList.toggle("hidden", modeSelectEl.value !== "__new__");
}

export function getCollectionName() {
  return collectionSelectEl.value === "__new__"
    ? newCollectionNameEl.value.trim() || "Selection Variables"
    : collectionSelectEl.value;
}

export function getModeName() {
  return modeSelectEl.value === "__new__"
    ? newModeNameEl.value.trim() || "Base"
    : modeSelectEl.value;
}

export function updateGridConfigVisibility() {
  gridConfigRowEl.classList.toggle("hidden", !gridEnabledEl.checked);
}

export function updateGridBaseUnitVisibility() {
  gridBaseUnitFieldEl.classList.toggle("hidden", gridSnapModeSelectEl.value !== "grid");
}

export function updateGridCustomStepsVisibility() {
  gridCustomStepsEl.classList.toggle("hidden", gridBaseUnitSelectEl.value !== "__custom__");
}

/** Preview of what an item will alias to, computed client-side with the same pure
 * functions the backend uses, so the review card never surprises the user. */
