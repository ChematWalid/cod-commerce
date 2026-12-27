import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

/** A named fact of a `<dl>`: its name above its value. */
export function Fact({ labelId, children }: { readonly labelId: string; readonly children: ReactNode }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid content-start gap-1">
      <dt className="text-muted-foreground text-xs">{i18n._(labelId)}</dt>
      <dd className="text-sm [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
