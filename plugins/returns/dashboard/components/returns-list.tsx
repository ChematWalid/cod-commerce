import type { Province, ReturnRow } from '@cod/shared';
import { Fact } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ROW_TEST_ID } from '../constants';
import { ActionCell, CustomerCell, DateCell, ItemsCell, OrderCell, ShipmentCell } from './cells';

export interface ReturnsListProps {
  readonly rows: readonly ReturnRow[];
  readonly wilayas: readonly Province[];
  readonly canProcess: boolean;
  readonly onOpen: (id: string) => void;
}

const CELL = 'whitespace-normal align-top';
const COLUMNS = ['col-order', 'col-customer', 'col-items', 'col-shipment', 'col-date'] as const;

function ReturnTableRow({ row, wilayas, canProcess, onOpen }: ReturnsListProps & { readonly row: ReturnRow }) {
  return (
    <TableRow data-testid={ROW_TEST_ID}>
      <TableCell className={CELL}>
        <OrderCell row={row} />
      </TableCell>
      <TableCell className={CELL}>
        <CustomerCell row={row} wilayas={wilayas} />
      </TableCell>
      <TableCell className={CELL}>
        <ItemsCell row={row} />
      </TableCell>
      <TableCell className={CELL}>
        <ShipmentCell row={row} />
      </TableCell>
      <TableCell className={CELL}>
        <DateCell row={row} />
      </TableCell>
      <TableCell className={`${CELL} text-end`}>
        <ActionCell row={row} canProcess={canProcess} onOpen={onOpen} />
      </TableCell>
    </TableRow>
  );
}

function ReturnsTable(props: ReturnsListProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="hidden @4xl:block">
      <Table aria-label={i18n._('returns.title')}>
        <TableHeader>
          <TableRow>
            {COLUMNS.map((column) => (
              <TableHead key={column} className="text-start">
                {i18n._(`returns.${column}`)}
              </TableHead>
            ))}
            <TableHead className="text-end">
              <span className="sr-only">{i18n._('returns.col-action')}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {props.rows.map((row) => (
            <ReturnTableRow key={row.id} {...props} row={row} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ReturnCards({ rows, wilayas, canProcess, onOpen }: ReturnsListProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul aria-label={i18n._('returns.title')} className="grid gap-3 @4xl:hidden">
      {rows.map((row) => (
        <li key={row.id} data-testid={ROW_TEST_ID} className="bg-card grid gap-3 rounded-lg border p-3">
          <div className="flex items-start justify-between gap-3">
            <OrderCell row={row} />
            <ActionCell row={row} canProcess={canProcess} onOpen={onOpen} />
          </div>
          <CustomerCell row={row} wilayas={wilayas} />
          <dl className="grid grid-cols-2 gap-3">
            <Fact labelId="returns.col-items">
              <ItemsCell row={row} />
            </Fact>
            <Fact labelId="returns.col-shipment">
              <ShipmentCell row={row} />
            </Fact>
            <Fact labelId="returns.col-date">
              <DateCell row={row} />
            </Fact>
          </dl>
        </li>
      ))}
    </ul>
  );
}

/** The returns as a table where the page is wide enough, else as cards; nothing is dropped from either. */
export function ReturnsList(props: ReturnsListProps): ReactNode {
  return (
    <>
      <ReturnsTable {...props} />
      <ReturnCards {...props} />
    </>
  );
}
