import { createElement, type ReactNode } from 'react';

export const PLAINTEXT_STYLE = { unicodeBidi: 'plaintext' } as const;

/**
 * A buyer's address in its own reading order: "2 Chemin X" keeps its number first on an Arabic page. `plaintext` takes
 * the direction from the text itself; `bdi` and `dir` alone lose to the stock stylesheet's `direction: rtl` (issue 626).
 */
export function AddressText({ children }: { readonly children: ReactNode }): ReactNode {
  // No JSX: the unit test imports this file, and the package's typecheck of its tests has no `--jsx`.
  return createElement('bdi', { style: PLAINTEXT_STYLE }, children);
}
