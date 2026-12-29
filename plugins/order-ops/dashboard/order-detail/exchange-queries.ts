import { sendForStore, type StoreScope, storeQuery, readRequestToken } from '@cod/plugin-merchant-shell/shell-api';
import { type ReturnableOrderView, type ReturnsPage, RETURN_ROUTES } from '@cod/shared';
import { useQuery } from '@tanstack/react-query';
import { ordersRequest, ordersSend } from '../api';
import type { ExchangePrefillDto } from '../order-create/dto';
import { EXCHANGE_PREFILL_QUERY_KEY, EXCHANGE_RETURN_QUERY_KEY, RETURNABLE_QUERY_KEY } from './constants';
import type { PickedUnits } from './model/line-picks';

/** The path of a returns route of order `id`. */
export const orderRoute = (route: string, id: string): string => route.replace(':id', id);

/** What the exchange form starts from, or why the order cannot be exchanged. */
export function useExchangePrefill(scope: StoreScope | null, orderId: string, enabled: boolean) {
  const query = storeQuery(
    EXCHANGE_PREFILL_QUERY_KEY,
    scope,
    () => ordersRequest<ExchangePrefillDto>(orderRoute(RETURN_ROUTES.exchangePrefill, orderId)),
    { orderId },
  );
  // Always read again: a return opened or a parcel moved changes whether the order can be exchanged.
  return useQuery({ ...query, enabled: enabled && scope !== null, retry: false, staleTime: 0 });
}

/** The order's lines that can still come back, and whether a return can be opened now. */
export function useReturnable(scope: StoreScope | null, orderId: string, enabled: boolean) {
  const query = storeQuery(
    RETURNABLE_QUERY_KEY,
    scope,
    () => ordersRequest<ReturnableOrderView>(orderRoute(RETURN_ROUTES.returnable, orderId)),
    { orderId },
  );
  return useQuery({ ...query, enabled: enabled && scope !== null, retry: false });
}

/** The open return of a delivered exchange, which the first order holds; null when nothing waits to be processed. */
export function useExchangeReturn(
  scope: StoreScope | null,
  exchange: { readonly orderNumber: string; readonly originalId: string } | null,
) {
  const query = storeQuery(
    EXCHANGE_RETURN_QUERY_KEY,
    scope,
    async () => {
      const params = { view: 'to-process', q: exchange?.orderNumber ?? '' };
      const { items } = await ordersRequest<ReturnsPage>(RETURN_ROUTES.list, params);
      return items.find((row) => row.kind === 'exchange' && row.codOrderId === exchange?.originalId)?.id ?? null;
    },
    { exchange },
  );
  return useQuery({ ...query, enabled: exchange !== null && scope !== null });
}

/** Opens a return of these units of a delivered order; the order stays as it is. */
export const openReturn = (
  scope: StoreScope | null,
  orderId: string,
  items: readonly PickedUnits[],
): Promise<{ readonly id: string }> => {
  const token = scope?.channelToken ?? null;
  return sendForStore(token, readRequestToken, () =>
    ordersSend<{ id: string }>(orderRoute(RETURN_ROUTES.open, orderId), 'POST', { items }, token ?? ''),
  );
};
