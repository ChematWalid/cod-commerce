import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { ORDER_LIST_PAGE_MAX } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { BULK_STOCK_WARNING_TEST_ID, STOCK_WARNINGS_KEY } from '../constants';
import { useOrderList } from '../hooks/use-order-list';
import { listFieldOf } from '../model/order-filters';
import type { OrderRowView } from '../model/order-row-view';
import { OrderLabel } from './order-label';

interface BulkStockWarningProps {
  readonly scope: StoreScope | null;
  readonly rows: readonly OrderRowView[];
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

export function BulkStockWarning({ scope, rows }: BulkStockWarningProps): ReactNode {
  const { i18n } = useLingui();
  const held = useHeldPermissions(scope);
  const maySee = held.has(STOCK_WARNINGS_KEY);
  const list = useOrderList(maySee ? scope : null, {
    tab: 'all',
    stock: 'short',
    ids: listFieldOf('ids', rows.map(({ id }) => id).join(',')),
    limit: ORDER_LIST_PAGE_MAX,
  });
  if (!maySee) return null;
  if (list.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
        <p>{i18n._('order-ops.bulk-stock-failed')}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void list.refetch()}>
          {i18n._('order-ops.retry')}
        </Button>
      </div>
    );
  }
  const shortIds = new Set(list.data?.items.map(({ id }) => id));
  const short = rows.filter(({ id }) => shortIds.has(id));
  return (
    <div role="status" aria-busy={list.isPending} data-testid={BULK_STOCK_WARNING_TEST_ID} className="text-sm">
      {list.isPending && <p className="text-muted-foreground">{i18n._('order-ops.stock-checking')}</p>}
      {short.length > 0 && <ShortOrders rows={short} />}
    </div>
  );
}
