import type { BackendMessage } from "../shared/protocol";

/** The only way the backend talks to the UI. */
export function postToUi(message: BackendMessage) {
  figma.ui.postMessage(message);
}
