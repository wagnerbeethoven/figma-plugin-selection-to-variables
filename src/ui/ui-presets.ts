import { cleanupPresetEl, colorToleranceEl, gridBaseUnitSelectEl, gridEnabledEl, matchExistingEl, scaleSnapEl } from "./ui-context";
import { CLEANUP_PRESETS, CleanupPresetId, detectPreset } from "./presets";

/** Segmented radios mirror their hidden select, which stays the single source of truth. */
export function syncSegments() {
  document.querySelectorAll<HTMLElement>("[data-segment-for]").forEach(group => {
    const select = document.getElementById(group.dataset.segmentFor ?? "") as HTMLSelectElement | null;
    if (!select) return;
    group.querySelectorAll<HTMLInputElement>("input").forEach(radio => { radio.checked = radio.value === select.value; });
  });
}

export function syncPresetSelect() {
  cleanupPresetEl.value = detectPreset({
    colorTolerance: colorToleranceEl.value,
    scaleSnap: scaleSnapEl.checked,
    matchExisting: matchExistingEl.checked,
    gridEnabled: gridEnabledEl.checked,
    gridBaseUnit: gridBaseUnitSelectEl.value,
  });
  syncSegments();
}

/** Wires the segmented radios and the preset selector. */
export function initPresets() {
  document.querySelectorAll<HTMLElement>("[data-segment-for]").forEach(group => {
    const select = document.getElementById(group.dataset.segmentFor ?? "") as HTMLSelectElement | null;
    if (!select) return;
    select.addEventListener("change", syncSegments);
    group.querySelectorAll<HTMLInputElement>("input").forEach(radio => radio.addEventListener("change", () => {
      if (!radio.checked || select.value === radio.value) return;
      select.value = radio.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }));
  });

  cleanupPresetEl.addEventListener("change", () => {
    const id = cleanupPresetEl.value as CleanupPresetId;
    if (id === "custom") return;
    const preset = CLEANUP_PRESETS[id];
    const set = (el: HTMLInputElement | HTMLSelectElement, value: string | boolean) => {
      if (typeof value === "boolean") (el as HTMLInputElement).checked = value; else el.value = value;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    set(colorToleranceEl, preset.colorTolerance);
    set(scaleSnapEl, preset.scaleSnap);
    set(matchExistingEl, preset.matchExisting);
    set(gridEnabledEl, preset.gridEnabled);
    if (preset.gridEnabled) set(gridBaseUnitSelectEl, preset.gridBaseUnit);
    syncPresetSelect();
  });
  [colorToleranceEl, scaleSnapEl, matchExistingEl, gridEnabledEl, gridBaseUnitSelectEl].forEach(el => el.addEventListener("change", syncPresetSelect));
}
