import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

/** A name above its value, inside a `<dl>`. */
export function Fact({ labelId, children }: { readonly labelId: string; readonly children: ReactNode }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid content-start gap-1">
      <dt className="text-muted-foreground text-xs">{i18n._(labelId)}</dt>
      <dd className="text-sm [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
