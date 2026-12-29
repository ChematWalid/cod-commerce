import { readRequestToken, sendForStore, type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import { type AcceptanceForm, type AcceptanceQuote, type RecordedAcceptance, RETURN_ROUTES } from '@cod/shared';
import { useQuery } from '@tanstack/react-query';
import { ordersRequest, ordersSend } from '../api';
import { ACCEPTANCE_QUERY_KEY, ACCEPTANCE_QUOTE_QUERY_KEY } from './constants';
import { orderRoute } from './exchange-queries';
import type { RecordBody, UndoBody } from './model/acceptance';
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

type AcceptanceWrite =
  { readonly kind: 'record'; readonly body: RecordBody } | { readonly kind: 'undo'; readonly body: UndoBody };

export const sendAcceptance = (
  scope: StoreScope | null,
  orderId: string,
  { kind, body }: AcceptanceWrite,
): Promise<RecordedAcceptance> => {
  const token = scope?.channelToken ?? null;
  const [route, method] =
    kind === 'undo' ? ([RETURN_ROUTES.acceptanceUndo, 'POST'] as const) : ([RETURN_ROUTES.acceptance, 'PUT'] as const);
  return sendForStore(token, readRequestToken, () =>
    ordersSend<RecordedAcceptance>(orderRoute(route, orderId), method, body, token ?? ''),
  );
};
