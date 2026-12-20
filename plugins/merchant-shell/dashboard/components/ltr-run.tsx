import { isolateLtr } from '@cod/shared';
import type { ReactNode } from 'react';

const LTR_STYLE = { direction: 'ltr', unicodeBidi: 'isolate', display: 'inline-block' } as const;

/**
 * Keeps a price, a SKU, a count or an id in reading order inside right-to-left text. The `dir` attribute alone does
 * nothing: the stock stylesheet sets `direction: rtl` on every element (P1.S2). Text children also carry the LRI and
 * PDI marks, so the order holds in a grid or `unicode-bidi: plaintext` cell where the styles alone did not (a mobile
 * card read "3 / 0"). For plain strings (toasts, messages) use `isolateLtr` from `@cod/shared`.
 */
export function LtrRun({ children }: { readonly children: ReactNode }): ReactNode {
  const text = typeof children === 'string' || typeof children === 'number' ? isolateLtr(children) : children;
  return (
    <span dir="ltr" style={LTR_STYLE}>
      {text}
    </span>
  );
}
