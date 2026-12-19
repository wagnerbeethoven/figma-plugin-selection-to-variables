import { t } from "../shared/i18n";
import { previewEl, state } from "./ui-context";
import { renderPagedList } from "./ui-cards";

export type TableCell = string | HTMLElement;

const cell = (tag: string, content: TableCell) => {
  const el = document.createElement(tag);
  if (typeof content === "string") el.textContent = content; else el.append(content);
  return el;
};

/** A paged table (100 rows per page) with a header row, drawn into `container`. */
export function renderPagedTable(container: HTMLElement, headers: string[], rows: TableCell[][], pageSize = 100) {
  renderPagedList(rows, container, row => {
    const tr = document.createElement("tr");
    row.forEach(content => tr.append(cell("td", content)));
    return tr;
  }, "table", pageSize, () => {
    const tr = document.createElement("tr");
    headers.forEach(header => tr.append(cell("th", header)));
    return tr;
  });
}

export type PreviewEntry = { name: string; action: string; primitive?: string; linked?: string; matchedFrom?: string };

/** Fills the creation preview: counts, how many layers will be bound, and the table of affected variables. */
export function renderPreviewEntries(entries: PreviewEntry[]) {
  const counts = { create: 0, reuse: 0, update: 0, link: 0 };
  entries.forEach(entry => { counts[entry.action as keyof typeof counts]++; });
  const summary = document.createElement("p");
  summary.textContent = t("preview_counts", state.locale, counts) + (counts.link ? " " + t("preview_linked", state.locale, counts) : ""); previewEl.append(summary);
  const matched = entries.filter(entry => entry.matchedFrom).length;
  if (matched > 0) {
    const note = document.createElement("p");
    note.textContent = t("preview_matched_count", state.locale, { count: matched });
    previewEl.append(note);
  }
  const included = state.items.filter(item => item.include);
  const bound = included.reduce((n, item) => n + item.bindings.length, 0);
  const layers = new Set(included.flatMap(item => item.bindings.map(binding => binding.nodeId))).size;
  if (bound > 0) {
    const apply = document.createElement("p");
    apply.textContent = t("preview_apply_impact", state.locale, { bindings: bound, layers });
    previewEl.append(apply);
  }
  const details = document.createElement("details"); details.className = "disclosure";
  const title = document.createElement("summary"); title.textContent = t("preview_details", state.locale); details.append(title);
  const list = document.createElement("div");
  let populated = false;
  details.addEventListener("toggle", () => {
    if (!details.open || populated) return;
    populated = true;
    const cell = (tag: string, text: string) => { const el = document.createElement(tag); el.textContent = text; return el; };
    const head = () => {
      const row = document.createElement("tr");
      row.append(cell("th", t("preview_col_status", state.locale)), cell("th", t("preview_col_variable", state.locale)), cell("th", t("preview_col_target", state.locale)));
      return row;
    };
    renderPagedList(entries, list, entry => {
      const row = document.createElement("tr");
      const status = document.createElement("td"), pill = cell("span", t("preview_" + entry.action, state.locale));
      pill.className = "status-pill"; pill.dataset.action = entry.action; status.append(pill);
      row.append(status, cell("td", entry.name), cell("td", entry.matchedFrom ? t("preview_matched", state.locale, { name: entry.matchedFrom }) : entry.linked ?? entry.primitive ?? ""));
      return row;
    }, "table", 100, head);

  });
  details.append(list); previewEl.append(details);
}
