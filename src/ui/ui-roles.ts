import { COLOR_ROLES, suggestRole, type ColorRole } from "../shared/color-role";
import { t } from "../shared/i18n";
import { state, type UiItem } from "./ui-context";
import { applyRole } from "./ui-cards";

/** Colors whose uses point to another role than the one they have now, grouped by the suggested role. */
export function collectRoleSuggestions(items: UiItem[]): Map<ColorRole, UiItem[]> {
  const byRole = new Map<ColorRole, UiItem[]>();
  for (const item of items) {
    if (item.type !== "COLOR" || item.roleEdited) continue;
    const suggestion = suggestRole(item.roleVotes, item.category);
    if (!suggestion) continue;
    const list = byRole.get(suggestion.role) ?? []; list.push(item); byRole.set(suggestion.role, list);
  }
  return new Map([...byRole].sort((a, b) => COLOR_ROLES.indexOf(a[0]) - COLOR_ROLES.indexOf(b[0])));
}

/** A panel at the top of the color list: "12 colors look like Text", with a button to confirm each group. */
export function renderRoleSuggestions(container: HTMLElement, items: UiItem[]) {
  const suggestions = collectRoleSuggestions(items);
  if (!suggestions.size) return;
  const loc = state.locale;
  const total = [...suggestions.values()].reduce((sum, list) => sum + list.length, 0);
  const details = document.createElement("details"); details.className = "disclosure role-suggestions"; details.open = true;
  const title = document.createElement("summary"); title.textContent = t("role_suggest_title", loc, { count: total }); details.append(title);
  const help = document.createElement("p"); help.className = "summary-text"; help.textContent = t("role_suggest_help", loc); details.append(help);
  for (const [role, list] of suggestions) {
    const row = document.createElement("div"); row.className = "role-suggestion";
    const label = document.createElement("span");
    label.textContent = t("role_suggest_row", loc, { count: list.length, role: t("role_" + role, loc).toLowerCase() });
    label.title = list.slice(0, 10).map(item => item.name).join("\n");
    const apply = document.createElement("button"); apply.className = "btn-ghost btn-auto"; apply.textContent = t("role_apply", loc);
    apply.addEventListener("click", () => applyRole(list, role));
    row.append(label, apply); details.append(row);
  }
  if (suggestions.size > 1) {
    const all = document.createElement("button"); all.className = "btn-ghost btn-auto"; all.textContent = t("role_apply_all", loc);
    all.addEventListener("click", () => { for (const [role, list] of suggestions) applyRole(list, role); });
    details.append(all);
  }
  container.append(details);
}
