import { useLingui } from '@lingui/react';
import { type ReactNode, useId } from 'react';

export function Section({ titleId, children }: { readonly titleId: string; readonly children: ReactNode }): ReactNode {
  const { i18n } = useLingui();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="bg-card border-border rounded-lg border p-4">
      <h2 id={headingId} className="mb-3 text-base font-semibold text-balance">
        {i18n._(titleId)}
      </h2>
      {children}
    </section>
  );
}
