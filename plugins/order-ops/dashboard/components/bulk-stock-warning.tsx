import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { BULK_STOCK_WARNING_TEST_ID } from '../constants';
import type { BulkStock } from '../hooks/use-bulk-stock';
import type { OrderRowView } from '../model/order-row-view';
import { OrderLabel } from './order-label';

interface BulkStockWarningProps {
  readonly rows: readonly OrderRowView[];
  readonly stock: BulkStock;
}

function ShortOrders({ rows }: Pick<BulkStockWarningProps, 'rows'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-2 text-pretty">
      <p>{i18n._('order-ops.bulk-stock-short', { count: rows.length })}</p>
      <ul className="max-h-40 list-disc overflow-y-auto ps-5 font-medium">
        {rows.map((row) => (
          <li key={row.id}>
            <OrderLabel row={row} />
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">{i18n._('order-ops.bulk-stock-short-then')}</p>
    </div>
  );
}

export function BulkStockWarning({ rows, stock }: BulkStockWarningProps): ReactNode {
  const { i18n } = useLingui();
  if (stock.hasFailed) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
        <p>{i18n._('order-ops.bulk-stock-failed')}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={stock.retry}>
          {i18n._('order-ops.retry')}
        </Button>
      </div>
    );
  }
  const short = rows.filter(({ id }) => stock.shortIds.has(id));
  return (
    <div role="status" data-testid={BULK_STOCK_WARNING_TEST_ID} className="text-sm">
      {stock.isChecking && <p className="text-muted-foreground">{i18n._('order-ops.stock-checking')}</p>}
      {!stock.isChecking && short.length > 0 && <ShortOrders rows={short} />}
    </div>
  );
}
