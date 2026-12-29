import type { DueEntryKind, DueEntryView, MemberNamesView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { ActionButton } from './action-button';
import { Day, Money, Name } from './atoms';
import { METHOD_IDS } from './entry-fields';
import { Member } from './member';

interface DueHistoryProps {
  readonly entries: readonly DueEntryView[];
  readonly labelIds: Readonly<Record<DueEntryKind, string>>;
  readonly members: MemberNamesView;
  readonly correctable: readonly DueEntryKind[];
  readonly onCorrect: (entry: DueEntryView) => void;
}

function HistoryEntry({ entry, ...props }: Omit<DueHistoryProps, 'entries'> & { readonly entry: DueEntryView }) {
  const { i18n } = useLingui();
  const { labelIds, members, correctable, onCorrect } = props;
  const label = i18n._(labelIds[entry.kind]);
  return (
    <li className="grid justify-items-start gap-1 text-sm">
      <span>
        {entry.kind === 'amount' && entry.amount === null ? i18n._('finance.entry-no-reduction') : label}{' '}
        {entry.amount !== null && <Money amount={entry.amount} />} · <Day at={entry.occurredAt} />
        {entry.method !== null && <> · {i18n._(METHOD_IDS[entry.method])}</>}
        {entry.kind === 'given-back' && entry.walletId === null && <> · {i18n._('finance.from-next-payout')}</>}
      </span>
      {entry.note !== null && (
        <span className="text-muted-foreground">
          <Name>{entry.note}</Name>
        </span>
      )}
      <Member id={entry.actorId} members={members} />
      {correctable.includes(entry.kind) && (
        <ActionButton
          labelId="finance.correct"
          of={label}
          onPress={() => {
            onCorrect(entry);
          }}
        />
      )}
    </li>
  );
}

export function DueHistory({ entries, ...props }: DueHistoryProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <details className="w-full">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm underline underline-offset-2">
        {i18n._('finance.history')}
      </summary>
      <ul className="grid gap-3">
        {entries.map((entry) => (
          <HistoryEntry key={entry.id} entry={entry} {...props} />
        ))}
      </ul>
    </details>
  );
}
