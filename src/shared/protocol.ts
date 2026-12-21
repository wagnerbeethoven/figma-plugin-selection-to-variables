/**
 * Messages between the UI and the plugin backend, in one place.
 * `UiMessage` is what the UI sends; the payload types below are what the backend posts back.
 */
import type { ContrastScan } from "./contrast";
import type { GenerateDesignSystemPayload } from "../backend/design-guide";
import type { RawItem, ItemGroup } from "../backend/scan-items";
import type { TextStyleDiagnostics } from "../backend/style-candidates";
import type { RgbaValue } from "../backend/value-helpers";
import type { ModeResult } from "../backend/second-mode";
import type { Locale } from "./i18n";
import type { PlanErrorDetail } from "./plan-errors";
import type { NamingMode, TokenBinding } from "./naming";
import type { GridConfig, VariableKind } from "./shared";

export type VariableDraft = {
  occurrences?: number;
  category?: string;
  primitiveName?: string;
  bindings?: TokenBinding[];
  id: string;
  include: boolean;
  group: ItemGroup;
  name: string;
  type: VariableKind;
  value: RgbaValue | string | number;
};

export type ScanPayload = {
  requestId?: number;
  type: "scan-result";
  items: RawItem[];
  contrast?: ContrastScan;
  colorStyles: Array<{
    key: string;
    name: string;
    category: string;
    value: RgbaValue;
    occurrences: number;
  }>;
  effectStyles: Array<{
    key: string;
    name: string;
    category: string;
    effects: Array<Record<string, unknown>>;
    occurrences: number;
  }>;
  textStyles: Array<{
    key: string;
    name: string;
    occurrences: number;
    signature: {
      fontName: {
        family: string;
        style: string;
      };
      fontSize: number;
      lineHeight: {
        unit: string;
        value?: number;
      };
      letterSpacing: {
        unit: string;
        value: number;
      };
      paragraphSpacing: number;
      textCase: string;
      textDecoration: string;
    };
  }>;
  selectionCount: number;
  repeatedCount: number;
  textStyleDiagnostics: TextStyleDiagnostics;
  selectedNodeTypes: string[];
  acceptedNodeTypes: string[];
};

export type FeedbackPayload = {
  type: "action-feedback";
  level: "info" | "success" | "warning" | "error";
  message: string;
};

export type BackendReadyPayload = {
  type: "backend-ready";
};

export type CollectionsLoadedPayload = {
  type: "collections-loaded";
  collections: Array<{
    name: string;
    modes: string[];
  }>;
};


export type CreatePayload = {
  type: "create-variables" | "preview-variables";
  collectionName: string;
  modeName: string;
  bindToSelection: boolean;
  items: VariableDraft[];
  namingMode?: NamingMode;
  gridConfig?: GridConfig;
  colorAliasEnabled?: boolean;
  colorTolerance?: number;
  scaleSnap?: boolean;
  matchExisting?: boolean;
  primitiveStyle?: "value" | "scale";
};

export type CreateTextStylesPayload = {
  type: "create-text-styles";
  applyToSelection: boolean;
  styles?: Array<{
    key: string;
    name: string;
  }>;
};

export type CreateColorStylesPayload = {
  type: "create-color-styles";
  applyToSelection: boolean;
  styles?: Array<{
    key: string;
    name: string;
  }>;
};

export type CreateEffectStylesPayload = {
  type: "create-effect-styles";
  applyToSelection: boolean;
  styles?: Array<{
    key: string;
    name: string;
  }>;
};

export type ScanRequest = {
  namingMode?: NamingMode;
  type: "scan-selection";
  locale?: Locale;
  /** "page" scans every top-level layer of the current page. Later operations keep using that scope until the next scan. */
  scope?: "selection" | "page";
  /** Set after the user accepted the warning shown for very large pages. */
  confirmed?: boolean;
};

export type LoadPrefsRequest = {
  type: "load-prefs";
};

export type SavePrefsRequest = {
  type: "save-prefs";
  prefs: {
    namingMode?: NamingMode;
    collectionName: string;
    modeName: string;
    repeatedOnly: boolean;
    autoScanSelection: boolean;
    locale?: Locale;
  };
};

export type ModeRequest = { type: "set-mode-base" } | { type: "apply-mode-values"; modeName: string };

export type JournalRequest = { type: "begin-application" | "undo-application" };

export type ResizeWindowRequest = {
  type: "resize-window";
  mode: "default" | "maximized";
};

export type OpenUrlRequest = {
  type: "open-url";
  url: string;
};

/** UI → backend. */
export type UiMessage =
  | ScanRequest
  | CreatePayload
  | CreateTextStylesPayload
  | CreateColorStylesPayload
  | CreateEffectStylesPayload
  | GenerateDesignSystemPayload
  | LoadPrefsRequest
  | SavePrefsRequest
  | JournalRequest
  | ModeRequest
  | ResizeWindowRequest
  | OpenUrlRequest;

export type OperationFailure = { target: string; field: string; reason: string };

export type PreviewEntry = { name: string; action: string; primitive?: string; linked?: string; matchedFrom?: string };

/** Backend → UI. Each message is posted with `postToUi`, so a typo or a missing field fails the typecheck. */
export type BackendMessage =
  | BackendReadyPayload
  | CollectionsLoadedPayload
  | FeedbackPayload
  | ScanPayload
  | { type: "prefs-loaded"; prefs: Partial<SavePrefsRequest["prefs"]> }
  | { type: "selection-updated"; selectionCount: number }
  | { type: "scan-large"; layers: number; requestId?: number }
  | { type: "operation-complete"; requestId: number; failures: OperationFailure[] }
  | { type: "journal-state"; count: number }
  | { type: "creation-preview"; requestId?: number; entries?: PreviewEntry[]; error?: string; errorDetail?: PlanErrorDetail }
  | { type: "creation-summary"; target: string; created: number; reused: number; updated: number; linked?: number; applied?: number; primitivesCreated?: number }
  | { type: "mode-base-set"; count: number }
  | ({ type: "mode-values-result" } & ModeResult)
  | { type: "undo-result"; restored: number; partial: number; skipped: number }
  | { type: "guide-progress"; requestId?: number; message: string }
  | { type: "guide-summary"; requestId?: number; count: number; failed: boolean; missingFonts: string[] };

/** One UI handler per backend message type; the compiler flags a type with no handler. */
export type BackendHandlers = { [K in BackendMessage["type"]]: (message: Extract<BackendMessage, { type: K }>) => void };
