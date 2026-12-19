/** Ready-made combinations of the cleanup options. "custom" means the user changed them by hand. */
export type CleanupPresetId = "custom" | "conservative" | "cleanup" | "aggressive";

export type CleanupPreset = {
  colorTolerance: string;
  scaleSnap: boolean;
  matchExisting: boolean;
  gridEnabled: boolean;
  gridBaseUnit: string;
};

export const CLEANUP_PRESETS: Record<Exclude<CleanupPresetId, "custom">, CleanupPreset> = {
  // Only reuse what already exists; change nothing on the layers.
  conservative: { colorTolerance: "0", scaleSnap: false, matchExisting: true, gridEnabled: false, gridBaseUnit: "8" },
  // Remove barely visible differences and snap to common scales.
  cleanup: { colorTolerance: "0.5", scaleSnap: true, matchExisting: true, gridEnabled: true, gridBaseUnit: "4" },
  // Strongest consolidation; review the result before applying.
  aggressive: { colorTolerance: "1.5", scaleSnap: true, matchExisting: true, gridEnabled: true, gridBaseUnit: "8" },
};

export function detectPreset(current: CleanupPreset): CleanupPresetId {
  for (const [id, preset] of Object.entries(CLEANUP_PRESETS) as Array<[Exclude<CleanupPresetId, "custom">, CleanupPreset]>) {
    if (preset.colorTolerance === current.colorTolerance && preset.scaleSnap === current.scaleSnap
      && preset.matchExisting === current.matchExisting && preset.gridEnabled === current.gridEnabled
      && (!preset.gridEnabled || preset.gridBaseUnit === current.gridBaseUnit)) return id;
  }
  return "custom";
}
