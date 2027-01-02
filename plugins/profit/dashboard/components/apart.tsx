import { Section } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { APART_TEST_ID } from '../constants';

interface ApartProps {
  readonly titleId: string;
  readonly noteId: string;
  readonly children: ReactNode;
}

export function Apart({ titleId, noteId, children }: ApartProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Section titleId={titleId}>
      <div data-testid={APART_TEST_ID} className="bg-card grid grid-cols-1 gap-3 rounded-lg border p-3 @xl:p-4">
        <p className="text-sm">{i18n._(noteId)}</p>
        {children}
      </div>
    </Section>
  );
}
