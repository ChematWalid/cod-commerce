import { readRequestToken, sendForStore, type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import { type AcceptanceForm, type AcceptanceQuote, type RecordedAcceptance, RETURN_ROUTES } from '@cod/shared';
import { useQuery } from '@tanstack/react-query';
import { ordersRequest, ordersSend } from '../api';
import { ACCEPTANCE_QUERY_KEY, ACCEPTANCE_QUOTE_QUERY_KEY } from './constants';
import { orderRoute } from './exchange-queries';
import type { RecordBody } from './model/acceptance';
import type { PickedUnits } from './model/line-picks';

export function useAcceptanceForm(scope: StoreScope | null, orderId: string) {
  const query = storeQuery(
    ACCEPTANCE_QUERY_KEY,
    scope,
    () => ordersRequest<AcceptanceForm>(orderRoute(RETURN_ROUTES.acceptance, orderId)),
    { orderId },
  );
  return useQuery({
    ...query,
    ...{ enabled: scope !== null, retry: false, staleTime: 0, gcTime: 0 },
    ...{ refetchOnReconnect: false, refetchOnWindowFocus: false },
  });
}

export function useAcceptanceQuote(
  scope: StoreScope | null,
  orderId: string,
  kept: readonly PickedUnits[],
  enabled: boolean,
) {
  const query = storeQuery(
    ACCEPTANCE_QUOTE_QUERY_KEY,
    scope,
    () =>
      ordersSend<AcceptanceQuote>(
        orderRoute(RETURN_ROUTES.acceptanceQuote, orderId),
        'POST',
        { kept },
        scope?.channelToken ?? '',
      ),
    { orderId, kept },
  );
  return useQuery({ ...query, enabled: enabled && scope !== null, retry: false });
}

export const sendAcceptance = (
  scope: StoreScope | null,
  orderId: string,
  body: RecordBody,
): Promise<RecordedAcceptance> => {
  const token = scope?.channelToken ?? null;
  return sendForStore(token, readRequestToken, () =>
    ordersSend<RecordedAcceptance>(orderRoute(RETURN_ROUTES.acceptance, orderId), 'PUT', body, token ?? ''),
  );
};
