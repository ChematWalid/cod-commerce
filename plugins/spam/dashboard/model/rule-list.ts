/** The ids once the one at `index` moves `by` places (-1 up, +1 down); `null` when that leaves the list. */
export function movedIds(ids: readonly string[], index: number, by: -1 | 1): readonly string[] | null {
  const target = index + by;
  const moving = ids[index];
  const displaced = ids[target];
  if (moving === undefined || displaced === undefined) return null;
  return ids.map((id, at) => {
    if (at === index) return displaced;
    return at === target ? moving : id;
  });
}

const ENTRY_SEPARATORS = /[\n\r,،;]+/u;

/**
 * The entries of typed or pasted text for a list value: split at new lines, commas (also the Arabic one) and
 * semicolons, trimmed, blanks dropped. Whether an entry is valid is the server's call.
 */
export const entriesOf = (text: string): readonly string[] =>
  text
    .split(ENTRY_SEPARATORS)
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');

/** `items` with the new `entries` appended, an entry already there left out (the server also refuses duplicates). */
export const withEntries = (items: readonly string[], entries: readonly string[]): readonly string[] => [
  ...items,
  ...entries.filter((entry, at) => !items.includes(entry) && entries.indexOf(entry) === at),
];
