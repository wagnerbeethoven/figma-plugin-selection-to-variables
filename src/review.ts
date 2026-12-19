export type ReviewDraft = { name: string; include: boolean; roleEdited?: boolean; category?: string; suggestedName?: string; changed?: boolean; value?: unknown };

/**
 * defaultInclude decides the checkbox of an item that was not in the previous scan; items seen before keep their choice.
 * renameEdited adapts a name the user edited by hand, for example when the naming style changed between scans.
 */
export function reconcileReview<T extends { name: string; value?: unknown }>(incoming: T[], previous: Array<T & ReviewDraft>, key: (item: T) => string, defaultInclude: (item: T) => boolean = () => true, renameEdited: (name: string) => string = name => name): Array<T & ReviewDraft> {
  const drafts = new Map(previous.map(item => [key(item), item]));
  return incoming.map(item => {
    const old = drafts.get(key(item));
    const edited = old && old.name !== (old.suggestedName ?? old.name);
    const keepRole = Boolean(old?.roleEdited);
    return { ...item, suggestedName: item.name, name: edited ? renameEdited(old.name) : item.name, include: old?.include ?? defaultInclude(item),
      ...(keepRole ? { roleEdited: true, category: old!.category } : {}),
      changed: Boolean(old && JSON.stringify(old.value) !== JSON.stringify(item.value)) };
  });
}

export function matchesSearch(item: { name: string; category?: string; sources?: string[] }, query: string): boolean {
  return `${item.name} ${item.category ?? ""} ${(item.sources ?? []).join(" ")}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
}

export function reviewGroupPath(name: string): string {
  const parts = name.split("/");
  return parts.slice(0, Math.min(parts.length - 1, parts[1] === "typography" ? 3 : 2)).join("/") || "other";
}
