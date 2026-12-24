import type { ReactNode } from 'react';

const PLAINTEXT_STYLE = { unicodeBidi: 'plaintext' } as const;

/**
 * A buyer's address in its own reading order: "2 Chemin X" keeps its number first on an Arabic page. `plaintext` takes
 * the direction from the text itself; `bdi` and `dir` alone lose to the stock stylesheet's `direction: rtl` (issue 626).
 */
export function AddressText({ children }: { readonly children: ReactNode }): ReactNode {
  return <bdi style={PLAINTEXT_STYLE}>{children}</bdi>;
}
