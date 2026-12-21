import type { ContrastScan } from "../shared/contrast";
import type { Locale } from "../shared/i18n";
import type { NamingMode, TokenBinding } from "../shared/naming";
import type { SnapMode } from "../shared/shared";

/** Shared UI types, DOM references and review state. */
export type UiItem = {
  suggestedName?: string;
  /** Set when the user changed the role of a color; the choice then survives rescans. */
  roleEdited?: boolean;
  /** From the scan: how many uses of this color point to each role. */
  roleVotes?: Partial<Record<"text" | "background" | "surface" | "border" | "icon" | "action", number>>;
  changed?: boolean;
  primitiveName: string;
  bindings: TokenBinding[];
  id: string;
  include: boolean;
  group: "colors" | "texts" | "sizes";
  category: string;
  name: string;
  type: "COLOR" | "STRING" | "FLOAT";
  value: { r: number; g: number; b: number; a: number } | string | number;
  description: string;
  occurrences: number;
  sources: string[];
};

export type UiTextStyle = {
  suggestedName?: string;
  key: string;
  name: string;
  occurrences: number;
  include: boolean;
  signature: {
    fontName: { family: string; style: string };
    fontSize: number;
    lineHeight: { unit: string; value?: number };
    letterSpacing: { unit: string; value: number };
    paragraphSpacing: number;
    textCase: string;
    textDecoration: string;
  };
};

export type UiColorStyle = {
  suggestedName?: string;
  key: string;
  name: string;
  category: string;
  value: { r: number; g: number; b: number; a: number };
  occurrences: number;
  include: boolean;
};

export type UiEffectStyle = {
  suggestedName?: string;
  key: string;
  name: string;
  category: string;
  effects: Array<Record<string, unknown>>;
  occurrences: number;
  include: boolean;
};

export type UiPrefs = {
  namingMode?: NamingMode;
  collectionName: string;
  modeName: string;
  repeatedOnly: boolean;
  autoScanSelection: boolean;
  locale: Locale;
  gridEnabled?: boolean;
  gridSnapMode?: SnapMode;
  gridBaseUnit?: string; // raw <select> value: "4" | "8" | "10" | "__custom__"
  gridCustomSteps?: string;
  colorAliasEnabled?: boolean;
  colorTolerance?: string;
  scaleSnap?: boolean;
  matchExisting?: boolean;
  primitiveStyle?: string;
};

export type UiCollectionOption = {
  name: string;
  modes: string[];
};

export type ToastLevel = "info" | "success" | "warning" | "error";
export type ActionTarget = "variables" | "text-styles" | "color-styles" | "effect-styles";
export type ActiveTab = "colors" | "typography" | "sizes" | "effects";
export type UiTextStyleDiagnostics = {
  textNodesFound: number;
  styledSegmentsRead: number;
  styleCandidatesGenerated: number;
};

// ── DOM refs ──
export const searchEl = document.getElementById("reviewSearch") as HTMLInputElement;
export const previewEl = document.getElementById("creationPreview") as HTMLDivElement;
export const resultEl = document.getElementById("operationResults") as HTMLDivElement;
export const creationEmptyEl = document.getElementById("creationEmpty") as HTMLParagraphElement;
export const collapsedGroups = new Set<string>();
export const expandedGroups = new Set<string>();
export const groupCheckboxItems = new WeakMap<HTMLInputElement, readonly UiItem[]>();
export const itemCheckboxDrafts = new WeakMap<HTMLInputElement, UiItem>();
export const guideSections = new Set(["colors", "typography", "spacing", "radius", "effects"]);
export const guideStatusEl = document.getElementById("guideStatus") as HTMLDivElement;
export const guideResultEl = document.getElementById("guideResult") as HTMLDivElement;
export const colorsItemsEl = document.getElementById("colorsItems") as HTMLDivElement;
export const colorsStylesEl = document.getElementById("colorsStyles") as HTMLDivElement;
export const typographyItemsEl = document.getElementById("typographyItems") as HTMLDivElement;
export const typographyStylesEl = document.getElementById("typographyStyles") as HTMLDivElement;
export const typographyDiagnosticsEl = document.getElementById("typographyDiagnostics") as HTMLDivElement;
export const sizesItemsEl = document.getElementById("sizesItems") as HTMLDivElement;
export const effectsStylesEl = document.getElementById("effectsStyles") as HTMLDivElement;
export const designGuidePanelEl = document.getElementById("designGuidePanel") as HTMLDivElement;
export const summaryEl = document.getElementById("summary") as HTMLParagraphElement;
export const collectionSelectEl = document.getElementById("collectionSelect") as HTMLSelectElement;
export const newCollectionNameEl = document.getElementById("newCollectionName") as HTMLInputElement;
export const modeSelectEl = document.getElementById("modeSelect") as HTMLSelectElement;
export const newModeNameEl = document.getElementById("newModeName") as HTMLInputElement;
export const reviewCountEl = document.getElementById("reviewCount") as HTMLElement;
export const selectAllVisibleEl = document.getElementById("selectAllVisible") as HTMLButtonElement;
export const selectNoneVisibleEl = document.getElementById("selectNoneVisible") as HTMLButtonElement;
export const repeatedOnlyEl = document.getElementById("repeatedOnly") as HTMLInputElement;
export const autoScanSelectionEl = document.getElementById("autoScanSelection") as HTMLInputElement;
export const gridEnabledEl = document.getElementById("gridEnabled") as HTMLInputElement;
export const gridConfigRowEl = document.getElementById("gridConfigRow") as HTMLDivElement;
export const gridSnapModeSelectEl = document.getElementById("gridSnapModeSelect") as HTMLSelectElement;
export const gridBaseUnitFieldEl = document.getElementById("gridBaseUnitField") as HTMLDivElement;
export const gridBaseUnitSelectEl = document.getElementById("gridBaseUnitSelect") as HTMLSelectElement;
export const gridCustomStepsEl = document.getElementById("gridCustomSteps") as HTMLInputElement;
export const namingModeEl = document.getElementById("namingMode") as HTMLSelectElement;
export const namingHelpEl = document.getElementById("namingHelp") as HTMLParagraphElement;
export const colorAliasEnabledEl = document.getElementById("colorAliasEnabled") as HTMLInputElement;
export const matchExistingEl = document.getElementById("matchExistingEnabled") as HTMLInputElement;
export const primitiveStyleEl = document.getElementById("primitiveStyle") as HTMLSelectElement;
export const scaleSnapEl = document.getElementById("scaleSnapEnabled") as HTMLInputElement;
export const colorToleranceEl = document.getElementById("colorTolerance") as HTMLSelectElement;
export const exportButtonEl = document.getElementById("exportButton") as HTMLButtonElement;
export const auditCopyButtonEl = document.getElementById("auditCopyButton") as HTMLButtonElement;
export const auditCsvButtonEl = document.getElementById("auditCsvButton") as HTMLButtonElement;
export const cleanupPresetEl = document.getElementById("cleanupPreset") as HTMLSelectElement;
export const advancedOptionsEl = document.getElementById("advancedOptions") as HTMLDetailsElement;
export const exportFormatEl = document.getElementById("exportFormat") as HTMLSelectElement;
export const scanButtonEl = document.getElementById("scanButton") as HTMLButtonElement;
export const scanPageButtonEl = document.getElementById("scanPageButton") as HTMLButtonElement;
export const createButtonEl = document.getElementById("createButton") as HTMLButtonElement;
export const createApplyButtonEl = document.getElementById("createApplyButton") as HTMLButtonElement;
export const windowToggleButtonEl = document.getElementById("windowToggleButton") as HTMLButtonElement;
export const localeSelectEl = document.getElementById("localeSelect") as HTMLSelectElement;
export const aboutButtonEl = document.getElementById("aboutButton") as HTMLButtonElement;
export const aboutDialogEl = document.getElementById("aboutDialog") as HTMLDialogElement;
export const aboutCloseButtonEl = document.getElementById("aboutCloseButton") as HTMLButtonElement;
export const aboutVersionEl = document.getElementById("aboutVersion") as HTMLSpanElement;
export const aboutBuildDateEl = document.getElementById("aboutBuildDate") as HTMLSpanElement;
export const whatsNewSummaryEl = document.getElementById("whatsNewSummary") as HTMLElement;
export const whatsNewListEl = document.getElementById("whatsNewList") as HTMLUListElement;
export const toastEl = document.getElementById("toast") as HTMLDivElement;
export const statusDotEl = document.getElementById("statusDot") as HTMLSpanElement;
export const statusTextEl = document.getElementById("statusText") as HTMLSpanElement;
export const actionTargetEls = Array.from(document.querySelectorAll('input[name="actionTarget"]')) as HTMLInputElement[];

// Wizard
export const backButtonEl = document.getElementById("backButton") as HTMLButtonElement;
export const nextButtonEl = document.getElementById("nextButton") as HTMLButtonElement;
export const generateButtonEl = document.getElementById("generateButton") as HTMLButtonElement;
export const step1IndicatorEl = document.getElementById("step1Indicator") as HTMLDivElement;
export const step2IndicatorEl = document.getElementById("step2Indicator") as HTMLDivElement;
export const step3IndicatorEl = document.getElementById("step3Indicator") as HTMLDivElement;
export const step4IndicatorEl = document.getElementById("step4Indicator") as HTMLDivElement;
export const stepPanel1El = document.getElementById("stepPanel1") as HTMLDivElement;
export const stepPanel2El = document.getElementById("stepPanel2") as HTMLDivElement;
export const stepPanel3El = document.getElementById("stepPanel3") as HTMLDivElement;
export const stepPanel4El = document.getElementById("stepPanel4") as HTMLDivElement;
export const tabButtonEls = Array.from(document.querySelectorAll(".tab")) as HTMLButtonElement[];
export const tabPanelEls = Array.from(document.querySelectorAll(".tab-panel")) as HTMLDivElement[];
export const tabColorsEl = document.getElementById("tabColors") as HTMLButtonElement;
export const tabTypographyEl = document.getElementById("tabTypography") as HTMLButtonElement;
export const tabSizesEl = document.getElementById("tabSizes") as HTMLButtonElement;
export const tabEffectsEl = document.getElementById("tabEffects") as HTMLButtonElement;

// ── State ──
export const state: {
  items: UiItem[];
  colorStyles: UiColorStyle[];
  effectStyles: UiEffectStyle[];
  textStyles: UiTextStyle[];
  textStyleDiagnostics: UiTextStyleDiagnostics;
  contrast?: ContrastScan;
  selectionCount: number;
  repeatedCount: number;
  collections: UiCollectionOption[];
  selectedNodeTypes: string[];
  acceptedNodeTypes: string[];
  busy: boolean;
  toastTimer: number | null;
  forcedShowAll: boolean;
  isMaximized: boolean;
  currentStep: 1 | 2 | 3 | 4;
  activeTab: ActiveTab;
  locale: Locale;
} = {
  items: [],
  colorStyles: [],
  effectStyles: [],
  textStyles: [],
  textStyleDiagnostics: {
    textNodesFound: 0,
    styledSegmentsRead: 0,
    styleCandidatesGenerated: 0
  },
  selectionCount: 0,
  repeatedCount: 0,
  collections: [],
  selectedNodeTypes: [],
  acceptedNodeTypes: [],
  busy: false,
  toastTimer: null,
  forcedShowAll: false,
  isMaximized: false,
  currentStep: 1,
  activeTab: "colors" as ActiveTab,
  locale: "en"
};

/** Requests sent to the plugin backend and still waiting for an answer. */
export const requests = {
  next: 0,
  pending: new Set<number>(),
  activeScan: undefined as number | undefined,
  scanRecoveryTimer: undefined as number | undefined,
};

/** The creation preview: which request is current and whether its result allows creating. */
export const preview = {
  requestId: 0,
  valid: false,
  entryCount: undefined as number | undefined,
  timer: undefined as number | undefined,
  recoveryTimer: undefined as number | undefined,
};

/** Pending timers of the review lists. */
export const review = {
  searchTimer: undefined as number | undefined,
  /** Naming mode of the last scan result, to tell a mode switch from a rescan. */
  lastScannedNaming: undefined as string | undefined,
  /** Inputs of the last consistency report; the report is skipped while they are unchanged. */
  lastAudit: null as { items: unknown; styles: unknown; contrast: unknown; key: string } | null,
};
export const modeNameEl = document.getElementById("modeName") as HTMLInputElement;
export const modeStatusEl = document.getElementById("modeStatus") as HTMLElement;
