import type { ReactNode } from 'react';

const LTR_STYLE = { direction: 'ltr', unicodeBidi: 'isolate', display: 'inline-block' } as const;

/**
 * Keeps a price, a SKU, a count or an id in reading order inside right-to-left text. The `dir` attribute alone does
 * nothing: the stock stylesheet sets `direction: rtl` on every element (P1.S2).
 */
export function LtrRun({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <span dir="ltr" style={LTR_STYLE}>
      {children}
    </span>
  );
}
