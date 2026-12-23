import { useState } from 'react';

/** The rows ticked on the list shown; another tab, filter, page or store (`key`) starts empty. */
export function useSelection(key: string) {
  const [stored, setStored] = useState<{ key: string; ids: ReadonlySet<string> }>({ key, ids: new Set() });
  const ids: ReadonlySet<string> = stored.key === key ? stored.ids : new Set();
  return {
    ids,
    tick: (changed: readonly string[], on: boolean): void => {
      const next = new Set(ids);
      for (const id of changed) {
        if (on) next.add(id);
        else next.delete(id);
      }
      setStored({ key, ids: next });
    },
    clear: (): void => {
      setStored({ key, ids: new Set() });
    },
  };
}
