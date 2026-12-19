import { auditCopyButtonEl, auditCsvButtonEl, state } from "./ui-context";
import { copyText, downloadText } from "./ui-dom";
import { t } from "../shared/i18n";
import { auditToCsv, auditToMarkdown, buildAuditLines, buildAuditReport, consistencyScore, type AuditReport } from "./audit";

let auditSnapshot: { report: AuditReport; score: number | null; markdown: string } | null = null;

/** Wires the report buttons. `toast` shows a message. */
export function initAudit(toast: (level: "success" | "warning", message: string) => void) {
  auditCopyButtonEl.addEventListener("click", () => {
    if (!auditSnapshot) return;
    const copied = copyText(auditSnapshot.markdown);
    toast(copied ? "success" : "warning", t(copied ? "toast_audit_copied" : "toast_audit_copy_failed", state.locale));
  });

  auditCsvButtonEl.addEventListener("click", () => {
    if (!auditSnapshot) return;
    const filename = "consistency-report.csv";
    downloadText(filename, "text/csv", auditToCsv(auditSnapshot.report, auditSnapshot.score));
    toast("success", t("toast_audit_csv", state.locale, { filename }));
  });
}

export function renderAuditReport(hasResults: boolean, projectedScore: () => number | null) {
  const body = document.getElementById("auditBody")!;
  const auditSummaryEl = document.getElementById("auditSummary")!;
  auditSummaryEl.textContent = t("audit_title", state.locale);
  body.replaceChildren();
  auditSnapshot = null;
  auditCopyButtonEl.disabled = auditCsvButtonEl.disabled = true;
  if (!hasResults) return;
  const loc = state.locale;
  const report = buildAuditReport(state.items, 4, state.colorStyles.map(s => ({ name: s.name, value: s.value })), state.contrast);
  const score = consistencyScore(report);
  const projected = projectedScore();
  const lines = buildAuditLines(report, score, projected, (key, params) => t(key, loc, params));
  lines.forEach((text, index) => {
    const p = document.createElement("p");
    p.className = index === 0 && score !== null ? "summary-text audit-score" : "summary-text";
    p.textContent = text; body.append(p);
  });
  auditSummaryEl.textContent = score === null ? t("audit_title", loc) : `${t("audit_title", loc)} · ${score}/100`;
  auditSnapshot = { report, score, markdown: auditToMarkdown(t("audit_title", loc), lines) };
  auditCopyButtonEl.disabled = auditCsvButtonEl.disabled = false;
}
