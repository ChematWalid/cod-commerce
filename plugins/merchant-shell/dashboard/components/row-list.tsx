import { useLingui } from '@lingui/react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { Fact } from './fact';

export interface Column<T> {
  readonly labelId: string;
  readonly cell: (row: T) => ReactNode;
  readonly isEnd?: boolean;
}

interface RowListProps<T> {
  readonly labelId: string;
  readonly testId: string;
  readonly rows: readonly T[];
  readonly columns: readonly [Column<T>, ...Column<T>[]];
  readonly actions?: (row: T) => ReactNode;
}

const endOf = ({ isEnd = false }: { readonly isEnd?: boolean }): string => (isEnd ? 'text-end' : 'text-start');

function WideRows<T extends { readonly id: string }>(props: RowListProps<T>): ReactNode {
  const { i18n } = useLingui();
  const { labelId, testId, rows, actions } = props;
  const columns =
    actions === undefined ? props.columns : [...props.columns, { labelId: 'finance.col-actions', cell: actions }];
  return (
    <div className="hidden @4xl:block">
      <Table aria-label={i18n._(labelId)}>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column.labelId} className={endOf(column)}>
                {i18n._(column.labelId)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id} data-testid={testId}>
              {columns.map((column) => (
                <TableCell key={column.labelId} className={`align-top whitespace-normal ${endOf(column)}`}>
                  {column.cell(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Cards<T extends { readonly id: string }>(props: RowListProps<T>): ReactNode {
  const { i18n } = useLingui();
  const { labelId, testId, rows, columns, actions } = props;
  const [heading, ...facts] = columns;
  return (
    <ul aria-label={i18n._(labelId)} className="grid grid-cols-1 gap-3 @4xl:hidden">
      {rows.map((row) => (
        <li key={row.id} data-testid={testId} className="bg-card grid grid-cols-1 gap-3 rounded-lg border p-3">
          {heading.cell(row)}
          <dl className="grid grid-cols-2 gap-3 [&>div:has(dd:empty)]:hidden">
            {facts.map(({ labelId: factId, cell }) => (
              <Fact key={factId} labelId={factId}>
                {cell(row)}
              </Fact>
            ))}
          </dl>
          {actions !== undefined && <div className="empty:hidden">{actions(row)}</div>}
        </li>
      ))}
    </ul>
  );
}

/** Rows of facts: a table where there is room for one, else a card for each row, headed by the first column. */
export function RowList<T extends { readonly id: string }>(props: RowListProps<T>): ReactNode {
  return (
    <>
      <WideRows {...props} />
      <Cards {...props} />
    </>
  );
}
