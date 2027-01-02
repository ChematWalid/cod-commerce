import {
  type StoreScope,
  storeQuery,
  useHeldPermissions,
  useIsStoreChosen,
} from '@cod/plugin-merchant-shell/shell-api';
import type { OrderStockView } from '@cod/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@vendure/dashboard';
import { ordersRequest } from '../api';
import { STOCK_WARNINGS_KEY } from '../constants';
import {
  CLIENT_HISTORY_QUERY_KEY,
  CUSTOM_FIELD_DEFINITIONS_QUERY_KEY,
  ORDER_COMMENTS_QUERY_KEY,
  ORDER_DETAIL_QUERY_KEY,
  ORDER_OFFER_OPTIONS_QUERY_KEY,
  ORDER_STOCK_QUERY_KEY,
  ORDER_TIMELINE_QUERY_KEY,
} from './constants';
import type {
  ClientHistoryDto,
  CustomFieldDefinitionDto,
  OfferOptionsDto,
  OrderCommentDto,
  OrderDetailDto,
  OrderTimelineDto,
} from './dto';

const DETAIL_QUERY = `query OrderOpsOrderDetail($id: String!) { codOrderDetail(id: $id) {
  id storeId orderNumber createdAt status isSpam scheduledAt confirmedAt assigneeId carrierAccountId editable editReach awaitsParcelAnswer paymentEditable
  exchange { ofOrderId siblingOrderId conflictWith money { credit state collect owed } }
  foundParcel { firstOrder { id orderNumber } madeOrders { id orderNumber } }
  customStatus { id name color }
  pills { delivery payment }
  items { variantId productId name sku quantity unitPrice lineTotal refusedQuantity originalUnitPrice kind contents { variantId quantity }
    components { variantId name sku quantity shareTotal refusedQuantity } isPack }
  totals { subtotal shipping shippingPriceSource discountTotal total itemCount collected }
  acceptance { acceptanceId kind cash }
  discounts { kind amount offerId code id note actorId createdAt }
  buyer { name phone wilayaCode communeOns communeName { name arabicName } address deliveryType note }
  standing { isBanned banReason customerId }
  source { channel source }
  customFields { values missingFields }
  assignment { how reason ruleId hops flagged assignedAt history { at fromAssigneeId toAssigneeId how reason actorKind actorId } }
  people { id name }
  allowedActions
  capabilities { ban }
} }`;
const TIMELINE_QUERY = `query OrderOpsOrderTimeline($id: String!) { codOrderTimeline(id: $id) {
  statusHistory { date status duration }
  events { at kind from to actorKind actorId changedFields diff { totalBefore totalAfter contentsChanged } mergedWith exchangeWith exchangeCode returnState note atLastCount { name wasBack } }
} }`;
const COMMENTS_QUERY = `query OrderOpsOrderComments($id: String!) { codOrderComments(id: $id) {
  id body authorId createdAt } }`;
const CLIENT_HISTORY_QUERY = `query OrderOpsClientHistory($orderId: String!) { codOrderClientHistory(orderId: $orderId) {
  orders delivered returned cancelled } }`;
const OFFER_OPTIONS_QUERY = `query OrderOpsOfferOptions($id: String!) { codOrderOfferOptions(id: $id) {
  now { kind quantity total delta closest freeDelivery }
  options { kind quantity total delta closest freeDelivery }
  unavailable } }`;
const CUSTOM_FIELDS_QUERY = `query OrderOpsCustomFieldDefinitions { orderCustomFieldDefinitions {
  key label { ar en } kind options required active sortOrder } }`;

/**
 * The order page's shell. Not store-bound: the order's store is only known from this answer, and the server reads an
 * order within every store the caller may reach; the page then moves to that store before it acts or reads more.
 */
export function useOrderDetail(orderId: string | undefined) {
  const isStoreChosen = useIsStoreChosen();
  return useQuery({
    queryKey: [...ORDER_DETAIL_QUERY_KEY, orderId ?? null],
    queryFn: async () =>
      (await api.query<{ readonly codOrderDetail: OrderDetailDto }>(DETAIL_QUERY, { id: orderId })).codOrderDetail,
    enabled: orderId !== undefined && isStoreChosen,
    retry: false,
  });
}

/** The order's status stages (with time spent) and its timeline rows. */
export function useOrderTimeline(scope: StoreScope | null, orderId: string) {
  return useQuery(
    storeQuery(
      ORDER_TIMELINE_QUERY_KEY,
      scope,
      async () =>
        (await api.query<{ readonly codOrderTimeline: OrderTimelineDto }>(TIMELINE_QUERY, { id: orderId }))
          .codOrderTimeline,
      { orderId },
    ),
  );
}

/** Whether the products the order still has to send are in stock; read only for a member who may see it. */
export function useOrderStock(scope: StoreScope | null, orderId: string) {
  const held = useHeldPermissions(scope);
  const query = storeQuery(
    ORDER_STOCK_QUERY_KEY,
    scope,
    () => ordersRequest<OrderStockView>(`/orders/${orderId}/stock`),
    {
      orderId,
    },
  );
  return useQuery({ ...query, enabled: scope !== null && held.has(STOCK_WARNINGS_KEY) });
}

/** The order's live comments. */
export function useOrderComments(scope: StoreScope | null, orderId: string) {
  return useQuery(
    storeQuery(
      ORDER_COMMENTS_QUERY_KEY,
      scope,
      async () =>
        (await api.query<{ readonly codOrderComments: readonly OrderCommentDto[] }>(COMMENTS_QUERY, { id: orderId }))
          .codOrderComments,
      { orderId },
    ),
  );
}

/** The buyer's counts by the order's phone; skipped for a masked order, which the server refuses. */
export function useClientHistory(scope: StoreScope | null, orderId: string, enabled: boolean) {
  const query = storeQuery(
    CLIENT_HISTORY_QUERY_KEY,
    scope,
    async () =>
      (await api.query<{ readonly codOrderClientHistory: ClientHistoryDto }>(CLIENT_HISTORY_QUERY, { orderId }))
        .codOrderClientHistory,
    { orderId },
  );
  return useQuery({ ...query, enabled });
}

/** The agent's upsell: the order now and each priced option above it, from the server's own re-price. */
export function useOfferOptions(scope: StoreScope | null, orderId: string, enabled: boolean) {
  const query = storeQuery(
    ORDER_OFFER_OPTIONS_QUERY_KEY,
    scope,
    async () =>
      (await api.query<{ readonly codOrderOfferOptions: OfferOptionsDto }>(OFFER_OPTIONS_QUERY, { id: orderId }))
        .codOrderOfferOptions,
    { orderId },
  );
  return useQuery({ ...query, enabled });
}

/** The business's custom order fields, in their order. */
export function useCustomFieldDefinitions(scope: StoreScope | null) {
  return useQuery(
    storeQuery(
      CUSTOM_FIELD_DEFINITIONS_QUERY_KEY,
      scope,
      async () =>
        (
          await api.query<{ readonly orderCustomFieldDefinitions: readonly CustomFieldDefinitionDto[] }>(
            CUSTOM_FIELDS_QUERY,
          )
        ).orderCustomFieldDefinitions,
    ),
  );
}
