import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

interface SectionProps {
  readonly titleId: string;
  readonly note?: ReactNode;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}

/** A titled part of a page, with its buttons at the end of the title's line. */
export function Section({ titleId, note, actions, children }: SectionProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <section aria-label={i18n._(titleId)} className="grid grid-cols-1 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          {i18n._(titleId)}
          {note !== undefined && <> · {note}</>}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** One quiet sentence. */
export function Quiet({ id }: { readonly id: string }): ReactNode {
  const { i18n } = useLingui();
  return <p className="text-muted-foreground text-sm">{i18n._(id)}</p>;
}
