import type { OrderListQuery } from '@cod/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { OrderListPageDto } from '../dto';
import { DEFAULT_ORDER_TAB, isNarrowed } from '../model/order-list-search';
import { orderRowViewOf, type RowContext } from '../model/order-row-view';
import { KeysetPager } from './keyset-pager';
import { EmptyList, LoadError, LoadingRows } from './list-states';
import { OrderCards } from './order-cards';
import { OrderRows, type RowSlots } from './order-rows';

interface OrderListBodyProps extends RowSlots {
  readonly list: UseQueryResult<OrderListPageDto, unknown>;
  readonly query: OrderListQuery;
  readonly context: RowContext;
  readonly onChange: (change: Partial<OrderListQuery>) => void;
  readonly onClear: () => void;
}

/**
 * Loading, error, empty and the rows, in that order. While another page or filter loads, the rows already shown stay
 * (marked busy for assistive tech) instead of flashing a skeleton (issue 491).
 */
export function OrderListBody({ list, query, context, onChange, onClear, ...slots }: OrderListBodyProps): ReactNode {
  if (list.isError && list.data === undefined) {
    return <LoadError error={list.error} onRetry={() => void list.refetch()} />;
  }
  if (list.data === undefined) return <LoadingRows />;
  const rows = list.data.items.map((row) => orderRowViewOf(row, context));
  if (rows.length === 0) {
    return <EmptyList tab={query.tab ?? DEFAULT_ORDER_TAB} narrowed={isNarrowed(query)} onClear={onClear} />;
  }
  return (
    <div aria-busy={list.isFetching} className="grid grid-cols-1 gap-4">
      <OrderRows rows={rows} {...slots} />
      <OrderCards rows={rows} {...slots} />
      <KeysetPager
        pageInfo={list.data.pageInfo}
        busy={list.isFetching}
        onPrevious={(before) => {
          onChange({ before, after: undefined });
        }}
        onNext={(after) => {
          onChange({ after, before: undefined });
        }}
      />
    </div>
  );
}
