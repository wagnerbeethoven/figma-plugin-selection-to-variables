import { UiColorStyle, UiEffectStyle, UiItem, UiTextStyle, collapsedGroups, expandedGroups, groupCheckboxItems, itemCheckboxDrafts, state } from "./ui-context";
import { escapeHtml, formatTextStyleValue, rgbaLabel, summarizeEffects } from "./ui-format";
import { computeAliasPreview } from "./ui-options";
import { reviewGroupPath } from "./review";
import { round } from "./shared";
import { COLOR_ROLES, renameForCategory, roleOf, withRole, type ColorRole } from "./color-role";
import { t } from "./i18n";

/** Callbacks into the main UI module, set once at startup (avoids a circular import). */
export const hooks = {
  scheduleImpactPreview: () => {},
  render: () => {},
  syncCreateActions: () => {},
  updateReviewCount: () => {},
};

/** Review cards, grouped lists and pagination for tokens and styles. */
export function renderPagedList<T>(items: T[], container: HTMLElement, build: (item: T) => HTMLElement, tag = "div", pageSize = 50, header?: () => HTMLElement) {
  let page = 0;
  const draw = (focusDirection?: string) => {
    container.replaceChildren();
    const list = document.createElement(tag); list.className = tag === "table" ? "preview-table" : "paged-items";
    if (header) list.append(header());
    const start = page * pageSize;
    for (const item of items.slice(start, start + pageSize)) list.append(build(item));
    container.append(list);
    if (items.length <= pageSize) return;
    const nav = document.createElement("nav"); nav.className = "list-pagination"; nav.setAttribute("aria-label", t("list_pages", state.locale));
    const status = document.createElement("span"); status.setAttribute("role", "status"); status.setAttribute("tabindex", "-1"); status.textContent = t("list_range", state.locale, { start: start + 1, end: Math.min(start + pageSize, items.length), total: items.length });
    const previous = document.createElement("button"), next = document.createElement("button");
    previous.className = next.className = "btn-ghost";
    previous.textContent = t("list_previous", state.locale); next.textContent = t("list_next", state.locale);
    previous.disabled = page === 0; next.disabled = start + pageSize >= items.length;
    previous.addEventListener("click", () => { if (page > 0) { page--; draw("previous"); } });
    next.addEventListener("click", () => { if (start + pageSize < items.length) { page++; draw("next"); } });
    nav.append(previous, status, next); container.append(nav);
    if (focusDirection) { const button = focusDirection === "next" ? next : previous; (button.disabled ? status : button).focus(); }
  };
  draw();
}

export function renderGroupInto(groupKey: "colors" | "texts" | "sizes", items: UiItem[], container: HTMLDivElement) {
  const groups = new Map<string, UiItem[]>();
  for (const item of items) { const path = reviewGroupPath(item.name); if (!groups.has(path)) groups.set(path, []); groups.get(path)!.push(item); }
  for (const [path, children] of [...groups].sort(([a],[b])=>a.localeCompare(b))) renderPathGroup(groupKey, children, container, path);
}

export function renderPathGroup(groupKey: "colors" | "texts" | "sizes", items: UiItem[], container: HTMLDivElement, path: string) {
  if (items.length === 0) return;

  const title = path;
  const nested = path !== reviewGroupPath(items[0].name);
  if (nested && !expandedGroups.has(path)) collapsedGroups.add(path);
  const bodyId = `group-body-${groupKey}-${encodeURIComponent(path)}`;

  const section = document.createElement("div");
  section.className = "group-section";

  const header = document.createElement("div");
  header.className = "group-header";
  header.setAttribute("role", "button");
  header.setAttribute("tabindex", "0");
  header.setAttribute("aria-expanded", String(!collapsedGroups.has(path)));
  header.setAttribute("aria-controls", bodyId);
  header.innerHTML = `<span>${escapeHtml(title)}</span><span style="font-weight:400;font-size:12px;font-variant-numeric:tabular-nums;" aria-hidden="true">${items.length}</span>`;

  const body = document.createElement("div");
  body.className = "group-body";
  body.id = bodyId;
  body.classList.toggle("collapsed", collapsedGroups.has(path));

  const toggle = () => {
    const collapsed = body.classList.toggle("collapsed");
    header.setAttribute("aria-expanded", String(!collapsed));
    if (collapsed) { collapsedGroups.add(path); expandedGroups.delete(path); }
    else { collapsedGroups.delete(path); expandedGroups.add(path); populate(); }
  };
  header.addEventListener("click", toggle);
  header.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
  });

  const select = document.createElement("input"); select.type = "checkbox";
  groupCheckboxItems.set(select, items);
  select.checked = items.every(item => item.include); select.indeterminate = !select.checked && items.some(item => item.include);
  select.setAttribute("aria-label", t("select_group", state.locale) + ": " + path);
  let groupRole: HTMLSelectElement | undefined;
  if (groupKey === "colors") {
    groupRole = document.createElement("select"); groupRole.className = "item-role-select group-role-select";
    groupRole.setAttribute("aria-label", `${t("role_group_set", state.locale)}: ${path}`);
    const placeholder = document.createElement("option"); placeholder.value = ""; placeholder.textContent = t("role_group_set", state.locale); groupRole.append(placeholder);
    for (const value of COLOR_ROLES) { const option = document.createElement("option"); option.value = value; option.textContent = t("role_" + value, state.locale); groupRole.append(option); }
    groupRole.addEventListener("change", () => { const chosen = groupRole!.value as ColorRole; groupRole!.value = ""; if (chosen) applyRole(items, chosen); });
  }
  select.addEventListener("change", () => { items.forEach(item => item.include = select.checked); syncReviewCheckboxes(); hooks.scheduleImpactPreview(); });
  const selectLabel = document.createElement("label"); selectLabel.className = "toggle"; selectLabel.append(select, document.createTextNode(t("select_group", state.locale))); if (groupRole) selectLabel.append(groupRole); body.append(selectLabel);
  let populated = false;
  const populate = () => {
  if (populated) return;
  populated = true;
  const depth = path.split("/").length;
  const children = new Map<string, UiItem[]>();
  const leaves: UiItem[] = [];
  for (const item of items) {
    const parts = item.name.split("/");
    if (parts.length <= depth + 1) leaves.push(item);
    else { const nextPath = parts.slice(0, depth + 1).join("/"); if (!children.has(nextPath)) children.set(nextPath, []); children.get(nextPath)!.push(item); }
  }
  if (leaves.length) {
    const cards = document.createElement("div");
    renderPagedList(leaves, cards, buildItemCard);
    body.append(cards);
  }
  for (const [nextPath, childItems] of [...children].sort(([a], [b]) => a.localeCompare(b))) renderPathGroup(groupKey, childItems, body, nextPath);
  };
  if (!collapsedGroups.has(path)) populate();

  section.appendChild(header);
  section.appendChild(body);
  container.appendChild(section);
}

export function syncReviewCheckboxes() {
  hooks.updateReviewCount();
  document.querySelectorAll<HTMLInputElement>("input").forEach(input => {
    const group = groupCheckboxItems.get(input);
    if (group) {
      input.checked = group.every(item => item.include);
      input.indeterminate = !input.checked && group.some(item => item.include);
    }
    const item = itemCheckboxDrafts.get(input);
    if (item) input.checked = item.include;
  });
}

/** Gives the colors a role: category, generated name, group visibility. Names stay unique across the review. */
export function applyRole(items: UiItem[], role: ColorRole) {
  const taken = new Set(state.items.map(item => item.name));
  for (const item of items) {
    if (item.type !== "COLOR") continue;
    const category = withRole(item.category, role);
    taken.delete(item.name);
    let name = renameForCategory(item.name, item.category, category);
    if (taken.has(name)) { let n = 2; while (taken.has(`${name}-${n}`)) n++; name = `${name}-${n}`; }
    taken.add(name);
    item.name = name; item.category = category; item.roleEdited = true;
    // The card moves to another group; open it so the change stays visible.
    const parts = name.split("/");
    for (let depth = 3; depth < parts.length; depth++) { const path = parts.slice(0, depth).join("/"); expandedGroups.add(path); collapsedGroups.delete(path); }
  }
  hooks.render();
  hooks.scheduleImpactPreview();
}

export function buildItemCard(item: UiItem) {
  const wrapper = document.createElement("article");
  wrapper.className = "item";
  const valueLabel = getValueLabel(item);
  const sourceSummary = getSourceSummary(item.sources);
  wrapper.title = [item.description, ...item.sources].filter(Boolean).join("\n");

  const colorPreview =
    item.type === "COLOR"
      ? (() => {
          const c = item.value as { r: number; g: number; b: number; a: number };
          return `<div class="color-chip" aria-hidden="true" style="background:rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${c.a})"></div>`;
        })()
      : "";

  const badgeClass = `badge-${item.group}`;
  const loc = state.locale;
  const groupLabel = escapeHtml(t(`group_${item.group}`, loc));
  const aliasTarget = computeAliasPreview(item);
  const aliasBadge = aliasTarget
    ? `<span class="badge badge-alias">${escapeHtml(t("badge_will_alias", loc))} ${escapeHtml(aliasTarget)}</span>`
    : "";

  const nameInput = document.createElement("input");
  nameInput.className = "item-name-input";
  nameInput.value = item.name;
  nameInput.setAttribute("aria-label", t("aria_name_token", loc));

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = item.include;
  checkbox.setAttribute("aria-label", `${t("checkbox_include", loc)}: ${item.name}`);
  itemCheckboxDrafts.set(checkbox, item);
  checkbox.className = "item-checkbox";

  nameInput.addEventListener("input", (e: Event) => {
    item.name = (e.target as HTMLInputElement).value;
    hooks.scheduleImpactPreview();
    checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  });

  checkbox.addEventListener("change", (e: Event) => {
    item.include = (e.target as HTMLInputElement).checked;
    syncReviewCheckboxes();
    hooks.scheduleImpactPreview();
  });

  wrapper.innerHTML = `
    <div class="item-line">
      ${colorPreview}
      <div class="item-main">
        <div class="item-value">${escapeHtml(valueLabel)}</div>
        <div class="item-occurrences" aria-hidden="true">${item.occurrences}×</div>
      </div>
    </div>
    <div class="item-meta">
      <span class="badge ${badgeClass}">${groupLabel}</span>
      ${item.changed ? `<span class="badge">${escapeHtml(t("value_changed", loc))}</span>` : ""}
      ${item.type === "COLOR" ? "" : `<span class="badge">${escapeHtml(item.category)}</span>`}
      ${aliasBadge}
      <span style="font-size:12px;color:var(--figma-color-text-secondary);">${escapeHtml(sourceSummary)}</span>
    </div>
  `;

  if (item.type === "COLOR") {
    const role = document.createElement("select");
    role.className = "item-role-select";
    role.setAttribute("aria-label", `${t("aria_color_role", loc)}: ${item.name}`);
    for (const value of COLOR_ROLES) {
      const option = document.createElement("option"); option.value = value; option.textContent = t("role_" + value, loc);
      role.append(option);
    }
    role.value = roleOf(item.category);
    role.addEventListener("change", () => applyRole([item], role.value as ColorRole));
    const meta = wrapper.querySelector(".item-meta") as HTMLElement;
    meta.insertBefore(role, meta.firstChild);
  }

  const mainEl = wrapper.querySelector(".item-main") as HTMLDivElement;
  mainEl.insertBefore(nameInput, mainEl.firstChild);
  mainEl.appendChild(checkbox);

  return wrapper;
}

export function buildTextStyleCard(item: UiTextStyle) {
  const wrapper = document.createElement("article");
  wrapper.className = "item";
  const family = item.signature?.fontName?.family ?? "Unknown";
  const style = item.signature?.fontName?.style ?? "Unknown";
  wrapper.title = `${family} ${style}`;

  wrapper.innerHTML = `
    <div class="item-line">
      <div class="item-main style-main">
        <input class="item-name-input" aria-label="${escapeHtml(t("aria_name_text_style", state.locale))}" value="${escapeHtml(item.name)}" />
        <div class="item-value">${escapeHtml(formatTextStyleValue(item))}</div>
        <div class="item-occurrences">${item.occurrences}×</div>
      </div>
    </div>
    <div class="item-meta">
      <span class="badge badge-style">${escapeHtml(t("badge_text_style", state.locale).toUpperCase())}</span>
      <span class="badge">${escapeHtml(family)}</span>
      <span style="font-size:12px;color:var(--figma-color-text-secondary);">${escapeHtml(style)}</span>
    </div>
  `;

  const input = wrapper.querySelector(".item-name-input") as HTMLInputElement;
  input.addEventListener("input", (e: Event) => {
    item.name = (e.target as HTMLInputElement).value;
    checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  });

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = item.include;
  checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  checkbox.className = "item-checkbox";
  checkbox.addEventListener("change", (e: Event) => {
    item.include = (e.target as HTMLInputElement).checked;
    hooks.syncCreateActions();
  });
  const mainEl = wrapper.querySelector(".item-main") as HTMLDivElement;
  mainEl.appendChild(checkbox);

  return wrapper;
}

export function buildColorStyleCard(item: UiColorStyle) {
  const wrapper = document.createElement("article");
  wrapper.className = "item";
  wrapper.title = rgbaLabel(item.value);

  wrapper.innerHTML = `
    <div class="item-line">
      <div class="color-chip" style="background:rgba(${Math.round(item.value.r * 255)},${Math.round(item.value.g * 255)},${Math.round(item.value.b * 255)},${item.value.a})" aria-hidden="true"></div>
      <div class="item-main style-main">
        <input class="item-name-input" aria-label="${escapeHtml(t("aria_name_color_style", state.locale))}" value="${escapeHtml(item.name)}" />
        <div class="item-value">${escapeHtml(rgbaLabel(item.value))}</div>
        <div class="item-occurrences">${item.occurrences}×</div>
      </div>
    </div>
    <div class="item-meta">
      <span class="badge badge-style">${escapeHtml(t("badge_color_style", state.locale).toUpperCase())}</span>
      <span class="badge">${escapeHtml(item.category)}</span>
    </div>
  `;

  const input = wrapper.querySelector(".item-name-input") as HTMLInputElement;
  input.addEventListener("input", (e: Event) => {
    item.name = (e.target as HTMLInputElement).value;
    checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  });

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = item.include;
  checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  checkbox.className = "item-checkbox";
  checkbox.addEventListener("change", (e: Event) => {
    item.include = (e.target as HTMLInputElement).checked;
    hooks.syncCreateActions();
  });
  const mainEl = wrapper.querySelector(".item-main") as HTMLDivElement;
  mainEl.appendChild(checkbox);

  return wrapper;
}

export function buildEffectStyleCard(item: UiEffectStyle) {
  const wrapper = document.createElement("article");
  wrapper.className = "item";
  wrapper.title = summarizeEffects(item.effects);

  wrapper.innerHTML = `
    <div class="item-line">
      <div class="item-main style-main">
        <input class="item-name-input" aria-label="${escapeHtml(t("aria_name_effect_style", state.locale))}" value="${escapeHtml(item.name)}" />
        <div class="item-value">${escapeHtml(summarizeEffects(item.effects))}</div>
        <div class="item-occurrences">${item.occurrences}×</div>
      </div>
    </div>
    <div class="item-meta">
      <span class="badge badge-style">${escapeHtml(t("badge_effect_style", state.locale).toUpperCase())}</span>
      <span class="badge">${escapeHtml(item.category)}</span>
    </div>
  `;

  const input = wrapper.querySelector(".item-name-input") as HTMLInputElement;
  input.addEventListener("input", (e: Event) => {
    item.name = (e.target as HTMLInputElement).value;
    checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  });

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = item.include;
  checkbox.setAttribute("aria-label", `${t("checkbox_include", state.locale)}: ${item.name}`);
  checkbox.className = "item-checkbox";
  checkbox.addEventListener("change", (e: Event) => {
    item.include = (e.target as HTMLInputElement).checked;
    hooks.syncCreateActions();
  });
  const mainEl = wrapper.querySelector(".item-main") as HTMLDivElement;
  mainEl.appendChild(checkbox);

  return wrapper;
}

export function groupItemsByType(items: UiItem[]) {
  return items.reduce(
    (acc, item) => {
      acc[item.group].push(item);
      return acc;
    },
    { colors: [] as UiItem[], texts: [] as UiItem[], sizes: [] as UiItem[] }
  );
}

export function getValueLabel(item: UiItem) {
  if (item.type === "COLOR") {
    return rgbaLabel(item.value as { r: number; g: number; b: number; a: number });
  }
  return String(item.value);
}

export function getSourceSummary(sources: string[]) {
  if (sources.length === 0) return t("source_none", state.locale);
  if (sources.length === 1) return sources[0];
  return `${sources[0]} ${t("source_more", state.locale, { count: sources.length - 1 })}`;
}
