import { Fact, ListPager } from '@cod/plugin-merchant-shell/shell-api';
import { formatAmount, formatDzdAmount, isolateLtr, type StockSheetChange, type StockSheetRow } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { SHEET_ROWS_PER_PAGE } from '../constants';
import { ItemName, Sku } from './atoms';

interface PagedRowsProps<Row extends StockSheetRow> {
  readonly label: string;
  readonly rows: readonly Row[];
  readonly children: (row: Row) => ReactNode;
}

export function PagedRows<Row extends StockSheetRow>({ label, rows, children }: PagedRowsProps<Row>): ReactNode {
  const [page, setPage] = useState(1);
  const start = (page - 1) * SHEET_ROWS_PER_PAGE;
  return (
    <div className="grid grid-cols-1 gap-3">
      <ul aria-label={label} className="divide-y rounded-lg border">
        {rows.slice(start, start + SHEET_ROWS_PER_PAGE).map((row) => (
          <li key={row.row} className="grid grid-cols-1 gap-3 p-3 @2xl:grid-cols-2">
            {children(row)}
          </li>
        ))}
      </ul>
      <ListPager
        page={page}
        total={rows.length}
        pageSize={SHEET_ROWS_PER_PAGE}
        onPage={setPage}
        previousId="inventory.previous-page"
        nextId="inventory.next-page"
      />
    </div>
  );
}

export function RowIdentity({ row }: { readonly row: StockSheetRow }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid content-start justify-items-start gap-1">
      {row.name !== '' && (
        <span className="font-medium">
          <ItemName>{row.name}</ItemName>
        </span>
      )}
      <Sku sku={row.sku} />
      {row.location !== undefined && (
        <span className="text-sm">
          <ItemName>{row.location}</ItemName>
        </span>
      )}
      <span className="text-muted-foreground text-xs">
        {i18n._('inventory.sheet-row', { number: isolateLtr(row.row) })}
      </span>
    </div>
  );
}

interface FigureProps {
  readonly now: number | null;
  readonly next: number | null;
  readonly write: (value: number) => string;
  readonly noneId: string;
}

function Figure({ now, next, write, noneId }: FigureProps): ReactNode {
  const { i18n } = useLingui();
  const textOf = (value: number | null): string => (value === null ? i18n._(noneId) : write(value));
  if (now === next) return <span className="text-muted-foreground">{textOf(now)}</span>;
  return i18n._('inventory.sheet-from-to', { from: textOf(now), to: textOf(next) });
}

export function ChangeFigures({ change: { now, next } }: { readonly change: StockSheetChange }): ReactNode {
  const { i18n } = useLingui();
  const units = (value: number): string => isolateLtr(formatAmount(value, i18n.locale));
  const money = (value: number): string => formatDzdAmount(value, i18n.locale);
  return (
    <dl className="grid grid-cols-2 gap-3 @2xl:grid-cols-3">
      <Fact labelId="inventory.quantity">
        <Figure now={now.quantity} next={next.quantity} write={units} noneId="inventory.not-counted" />
      </Fact>
      <Fact labelId="inventory.low-quantity">
        <Figure now={now.lowQuantity} next={next.lowQuantity} write={units} noneId="inventory.no-alert" />
      </Fact>
      {next.price !== undefined && (
        <Fact labelId="inventory.price">
          <Figure now={now.price ?? null} next={next.price} write={money} noneId="inventory.no-price" />
        </Fact>
      )}
    </dl>
  );
}
