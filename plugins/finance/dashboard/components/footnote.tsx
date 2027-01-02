import { NameText } from '@cod/plugin-merchant-shell/shell-api';
import type { MemberNamesView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

interface ByMemberProps {
  readonly memberId: string;
  readonly members: MemberNamesView;
}

export function ByMember({ memberId, members }: ByMemberProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {i18n._('finance.by')} <NameText>{members[memberId] ?? i18n._('finance.unknown-member')}</NameText>
    </>
  );
}

interface FootnoteProps {
  readonly note: string | null;
  readonly memberId: string | null;
  readonly members: MemberNamesView;
}

export function Footnote({ note, memberId, members }: FootnoteProps): ReactNode {
  return (
    <>
      {note !== null && (
        <span className="text-muted-foreground text-sm">
          <NameText>{note}</NameText>
        </span>
      )}
      {memberId !== null && (
        <span className="text-muted-foreground text-xs">
          <ByMember memberId={memberId} members={members} />
        </span>
      )}
    </>
  );
}
