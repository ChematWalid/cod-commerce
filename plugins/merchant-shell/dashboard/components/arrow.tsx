import type { ReactNode } from 'react';

/** "from → to": the arrow turns to point the reading direction in right-to-left text. */
export function Arrow(): ReactNode {
  return (
    <span aria-hidden className="inline-block rtl:rotate-180">
      →
    </span>
  );
}
