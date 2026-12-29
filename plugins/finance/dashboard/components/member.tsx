import type { MemberNamesView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { Name } from './atoms';

interface MemberProps {
  readonly id: string | null;
  readonly members: MemberNamesView;
}

export function Member({ id, members }: MemberProps): ReactNode {
  const { i18n } = useLingui();
  if (id === null) return null;
  return (
    <span className="text-muted-foreground text-xs">
      {i18n._('finance.by')} <Name>{members[id] ?? i18n._('finance.unknown-member')}</Name>
    </span>
  );
}
