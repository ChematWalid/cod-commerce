import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { FINANCE_ROUTES, type HeldOrdersView, LEDGER_PAGE_MAX } from '@cod/shared';
import { useEffect } from 'react';
import { usePages } from '../queries';

interface HeldOrdersAsked {
  readonly carrierAccountId: string;
  readonly heldKey: string;
  readonly disputedCount: number;
  readonly deliveredBefore?: string;
}

export function useHeldOrders(scope: StoreScope | null, asked: HeldOrdersAsked) {
  const { carrierAccountId, heldKey, disputedCount, deliveredBefore } = asked;
  const path = FINANCE_ROUTES.heldOrders.replace(':agentId', carrierAccountId);
  const params = { limit: String(LEDGER_PAGE_MAX), ...(deliveredBefore === undefined ? {} : { deliveredBefore }) };
  const pages = usePages<HeldOrdersView>(scope, path, params, heldKey);
  const { data, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = pages;
  const orders = data?.pages.flatMap(({ rows }) => rows) ?? [];
  const found = orders.filter(({ suggestLeaveOut }) => suggestLeaveOut).length;
  const isLooking = data === undefined || (hasNextPage && found < disputedCount);
  const mayLook = isLooking && hasNextPage && !isFetching && !isFetchNextPageError;
  useEffect(() => {
    if (mayLook) void fetchNextPage();
  }, [mayLook, fetchNextPage]);
  return { pages, orders, isReady: !isLooking, isFailed: isLooking && pages.isError };
}

export type HeldOrders = ReturnType<typeof useHeldOrders>;
