import { Fact } from '@cod/plugin-merchant-shell/shell-api';
import type { StockEntryView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { MOVEMENT_TEST_ID } from '../constants';
import {
  type Correcting,
  EntryAuthor,
  EntryChanged,
  EntryItem,
  EntryPrice,
  type EntryProps,
  EntryReason,
  When,
} from './movement-cells';

interface MovementsListProps {
  readonly entries: readonly StockEntryView[];
  readonly storeNameOf: (storeId: string) => string | null;
  readonly correcting: Correcting;
}

const CELL = 'whitespace-normal align-top';
const COLUMN_LABEL_IDS = [
  'inventory.col-date',
  'inventory.col-product',
  'inventory.col-change',
  'inventory.col-reason',
  'inventory.col-by',
];

const hasPrices = (entries: readonly StockEntryView[]): boolean => entries.some(({ price }) => price !== undefined);

interface MovementRowProps extends EntryProps {
  readonly storeName: string | null;
  readonly isPriced: boolean;
  readonly correcting: Correcting;
}

function MovementRow({ entry, storeName, isPriced, correcting }: MovementRowProps): ReactNode {
  return (
    <TableRow data-testid={MOVEMENT_TEST_ID}>
      <TableCell className={CELL}>
        <When entry={entry} />
      </TableCell>
      <TableCell className={CELL}>
        <EntryItem entry={entry} storeName={storeName} />
      </TableCell>
      <TableCell className={CELL}>
        <EntryChanged entry={entry} />
      </TableCell>
      <TableCell className={CELL}>
        <EntryReason entry={entry} correcting={correcting} />
      </TableCell>
      <TableCell className={CELL}>
        <EntryAuthor entry={entry} />
      </TableCell>
      {isPriced && (
        <TableCell className={`${CELL} text-end`}>
          <EntryPrice entry={entry} />
        </TableCell>
      )}
    </TableRow>
  );
}

function MovementsTable({ entries, storeNameOf, correcting }: MovementsListProps): ReactNode {
  const { i18n } = useLingui();
  const isPriced = hasPrices(entries);
  return (
    <div className="hidden @4xl:block">
      <Table aria-label={i18n._('inventory.movements')}>
        <TableHeader>
          <TableRow>
            {COLUMN_LABEL_IDS.map((id) => (
              <TableHead key={id} className="text-start">
                {i18n._(id)}
              </TableHead>
            ))}
            {isPriced && <TableHead className="text-end">{i18n._('inventory.col-price')}</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((entry) => (
            <MovementRow
              key={entry.id}
              entry={entry}
              storeName={storeNameOf(entry.storeId)}
              isPriced={isPriced}
              correcting={correcting}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function MovementCards({ entries, storeNameOf, correcting }: MovementsListProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul aria-label={i18n._('inventory.movements')} className="grid gap-3 @4xl:hidden">
      {entries.map((entry) => (
        <li key={entry.id} data-testid={MOVEMENT_TEST_ID} className="bg-card grid gap-3 rounded-lg border p-3">
          <EntryItem entry={entry} storeName={storeNameOf(entry.storeId)} />
          <dl className="grid grid-cols-2 gap-3">
            <Fact labelId="inventory.col-change">
              <EntryChanged entry={entry} />
            </Fact>
            <Fact labelId="inventory.col-reason">
              <EntryReason entry={entry} correcting={correcting} />
            </Fact>
            <Fact labelId="inventory.col-by">
              <EntryAuthor entry={entry} />
            </Fact>
            <Fact labelId="inventory.col-date">
              <When entry={entry} />
            </Fact>
            {typeof entry.price === 'number' && (
              <Fact labelId="inventory.col-price">
                <EntryPrice entry={entry} />
              </Fact>
            )}
          </dl>
        </li>
      ))}
    </ul>
  );
}

export function MovementsList(props: MovementsListProps): ReactNode {
  return (
    <>
      <MovementsTable {...props} />
      <MovementCards {...props} />
    </>
  );
}
