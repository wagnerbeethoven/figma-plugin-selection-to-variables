import { postToUi } from "../backend/post";
import { isAllowedSelectionNode } from "../backend/style-candidates";
import { type Locale } from "../shared/i18n";
import type { FeedbackPayload } from "../shared/protocol";


/** State that lives as long as the plugin is open. */
export const session = {
  locale: "en" as Locale,
  autoScan: false,
  scanTimer: undefined as number | undefined,
  queue: Promise.resolve() as Promise<void>,
  /** "page" scans every top-level layer; later operations keep that scope until the next scan. */
  scanScope: "selection" as "selection" | "page",
  scannedScope: "selection" as "selection" | "page",
  modeBaseIds: [] as string[] };

/** State of the message being handled; reset for every message. */
export const operation = {
  requestId: undefined as number | undefined,
  selection: null as readonly SceneNode[] | null,
  failures: [] as Array<{ target: string; field: string; reason: string }> };

export const AUTO_SCAN_DEBOUNCE_MS = 180;

export const DEFAULT_UI_SIZE = { width: 560, height: 720 };

export const MAXIMIZED_UI_SIZE = { width: 920, height: 900 };

export function currentSelection() { return operation.selection ?? figma.currentPage.selection; }

export const selectedNodes = () => currentSelection().filter(isAllowedSelectionNode);

export function postFeedback(level: FeedbackPayload["level"], message: string) {
  const payload: FeedbackPayload = {
    type: "action-feedback",
    level,
    message
  };
  postToUi(payload);
}
