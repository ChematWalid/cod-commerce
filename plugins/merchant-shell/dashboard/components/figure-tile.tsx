import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

interface FigureTileProps {
  readonly labelId: string;
  readonly note?: ReactNode;
  readonly isWide?: boolean;
  readonly children: ReactNode;
}

/** One figure with its name and a note, inside a `<dl>`. */
export function FigureTile({ labelId, note, isWide = false, children }: FigureTileProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div
      className={`bg-card grid content-start gap-1 rounded-lg border p-3 @xl:p-4 ${isWide ? 'col-span-2 @xl:col-span-1' : ''}`}
    >
      <dt className="text-muted-foreground text-xs @xl:text-sm">{i18n._(labelId)}</dt>
      <dd className="text-base font-semibold @xl:text-xl">{children}</dd>
      {note !== undefined && <dd className="text-muted-foreground text-xs">{note}</dd>}
    </div>
  );
}
