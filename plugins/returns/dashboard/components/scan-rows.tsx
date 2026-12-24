import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { isolateLtr } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { codeMessageIdOf } from '../model/errors';
import type { ScanEntry, ScanList } from '../model/scan-list';
import { numberOf } from '../model/split';
import { TapButton } from './atoms';
import { ActionCell, type ActionProps, ItemsCell, ShipmentCell } from './cells';

type RowActions = Pick<ActionProps, 'canProcess' | 'onOpen'> & { readonly onRemove: (id: string) => void };

interface Sent {
  readonly isSending: boolean;
}

/** `isSending`: a bulk that holds this row is being answered, so it stays to be told how it went. */
function ScanRow({ row, status, code, isSending, onRemove, ...actions }: ScanEntry & RowActions & Sent): ReactNode {
  const { i18n } = useLingui();
  return (
    <li className="grid gap-2 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          <LtrRun>{numberOf(row)}</LtrRun>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <ActionCell row={row} isDone={status === 'done'} {...actions} />
          <TapButton
            variant="ghost"
            disabled={isSending}
            aria-label={i18n._('returns.scan-remove-label', { number: isolateLtr(numberOf(row)) })}
            onClick={() => {
              onRemove(row.id);
            }}
          >
            {i18n._('returns.scan-remove')}
          </TapButton>
        </div>
      </div>
      <bdi className="[overflow-wrap:anywhere]">{row.customerName}</bdi>
      <ItemsCell row={row} />
      <ShipmentCell row={row} />
      {status === 'done' && (
        <Badge variant="outline" className="justify-self-start">
          {i18n._('returns.scan-processed')}
        </Badge>
      )}
      {status === 'failed' && <p className="text-destructive">{i18n._(codeMessageIdOf(code))}</p>}
    </li>
  );
}

type ScanRowsProps = RowActions & { readonly entries: ScanList; readonly sending: readonly string[] };

/** What was scanned, the latest first, each with what became of it. */
export function ScanRows({ entries, sending, ...actions }: ScanRowsProps): ReactNode {
  const { i18n } = useLingui();
  if (entries.length === 0) return <p className="text-muted-foreground text-sm">{i18n._('returns.scan-empty')}</p>;
  return (
    <ul aria-label={i18n._('returns.scan-list')} className="grid gap-2">
      {entries.map((entry) => (
        <ScanRow key={entry.row.id} {...entry} {...actions} isSending={sending.includes(entry.row.id)} />
      ))}
    </ul>
  );
}
