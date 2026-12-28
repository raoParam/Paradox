/**
 * Lightweight, immutable, typed registry for game content (abilities, anomalies,
 * levels, chapters, avatars, cosmetics, achievements, seasonal events).
 */
export interface ContentRegistry<TId extends string, TEntry extends { readonly id: TId }> {
  readonly name: string;
  readonly byId: Readonly<Record<TId, TEntry>>;
  ids(): readonly TId[];
  list(): readonly TEntry[];
  has(id: string): id is TId;
  get(id: TId): TEntry;
  tryGet(id: string): TEntry | undefined;
  filter(predicate: (entry: TEntry) => boolean): TEntry[];
}

export function createRegistry<TId extends string, TEntry extends { readonly id: TId }>(
  name: string,
  entries: readonly TEntry[]
): ContentRegistry<TId, TEntry> {
  const map = new Map<TId, TEntry>();
  const byId = {} as Record<TId, TEntry>;
  const orderedIds: TId[] = [];
  const orderedEntries: TEntry[] = [];

  for (const entry of entries) {
    if (map.has(entry.id)) {
      throw new Error(`Duplicate id "${entry.id}" in registry "${name}"`);
    }
    map.set(entry.id, entry);
    byId[entry.id] = entry;
    orderedIds.push(entry.id);
    orderedEntries.push(entry);
  }

  return {
    name,
    byId: Object.freeze(byId),
    ids: () => orderedIds,
    list: () => orderedEntries,
    has: (id: string): id is TId => map.has(id as TId),
    get: (id: TId): TEntry => {
      const found = map.get(id);
      if (!found) {
        throw new Error(`Unknown id "${id}" in registry "${name}"`);
      }
      return found;
    },
    tryGet: (id: string): TEntry | undefined => map.get(id as TId),
    filter: (predicate) => orderedEntries.filter(predicate),
  };
}
