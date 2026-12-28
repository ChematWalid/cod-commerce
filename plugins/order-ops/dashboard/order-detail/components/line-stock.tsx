import type { OrderStockLine } from '@cod/shared';
import { formatAmount, isolateLtr } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { COLOR_SWATCH_CLASSES } from '../../model/colors';
import { LINE_STOCK_TEST_ID } from '../constants';
import { stockTextIdOf } from '../model/line-stock';
import type { useOrderStock } from '../queries';

export function LineStock({ line }: { readonly line: OrderStockLine | undefined }): ReactNode {
  const { i18n } = useLingui();
  if (line === undefined) return null;
  const count = line.available === undefined ? '' : isolateLtr(formatAmount(line.available, i18n.locale));
  const dot = COLOR_SWATCH_CLASSES[line.isShort ? 'amber' : 'green'];
  return (
    <p data-testid={LINE_STOCK_TEST_ID} className="text-muted-foreground flex items-baseline gap-2 text-xs">
      <span aria-hidden className={`${dot} size-2 shrink-0 rounded-full`} />
      <span>{i18n._(stockTextIdOf(line), { count })}</span>
    </p>
  );
}

export function StockReadState({ stock }: { readonly stock: ReturnType<typeof useOrderStock> }): ReactNode {
  const { i18n } = useLingui();
  if (stock.isLoading) {
    return (
      <p role="status" className="text-muted-foreground pt-2 text-xs">
        {i18n._('order-ops.stock-checking')}
      </p>
    );
  }
  if (!stock.isError) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 pt-2 text-sm">
      <p>{i18n._('order-ops.stock-check-failed')}</p>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => void stock.refetch()}>
        {i18n._('order-ops.retry')}
      </Button>
    </div>
  );
}
