import { getApiBaseUrl } from '@/vdb/utils/config-utils.js';
import { readRequestToken, sendForStore, type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import { type Province, RETURN_ROUTES, type StorefrontPack, type Town } from '@cod/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@vendure/dashboard';
import { ordersRequest, ordersSend } from '../api';
import { orderRoute } from '../order-detail/exchange-queries';
import { mutate } from '../queries';
import {
  COMMUNES_QUERY_KEY,
  DUPLICATE_PREFILL_QUERY_KEY,
  EXCHANGE_QUOTE_QUERY_KEY,
  ORDER_EDIT_PREVIEW_QUERY_KEY,
  ORDER_QUOTE_QUERY_KEY,
  PACK_OPTIONS_QUERY_KEY,
  PRODUCT_SEARCH_QUERY_KEY,
  PRODUCT_SEARCH_TAKE,
  PROVINCE_BY_CODE_ENDPOINT,
  STOPDESK_QUERY_KEY,
} from './constants';
import type {
  CommuneDto,
  EditPreviewDto,
  ExchangeQuoteDto,
  PickerProductDto,
  PlacedOrderDto,
  PrefillDto,
  QuoteDto,
} from './dto';

const CLIENT_FIELDS = 'name phone wilayaCode communeOns address deliveryType note';
const QUOTE_FIELDS = 'total shipping discounts lineProblems { variantId reason line } deliveryPriced';
const PLACED_FIELDS = 'id orderNumber status';
const PREVIEW_FIELDS = `before { goods shipping discounts total } after { goods shipping discounts total }
  delta drift lines { variantId quantity unitPrice lineTotal contents { variantId quantity } }`;

const QUOTE_QUERY = `query OrderOpsOrderQuote($input: CodOrderQuoteInput!) {
  codOrderQuote(input: $input) { ${QUOTE_FIELDS} } }`;
const PREFILL_QUERY = `query OrderOpsDuplicatePrefill($id: String!) { codOrderDuplicatePrefill(id: $id) {
  client { ${CLIENT_FIELDS} } items { variantId productId quantity contents { variantId quantity } } original { total }
  calculated { ${QUOTE_FIELDS} } copiedFrom } }`;
const EDIT_PREVIEW_QUERY = `query OrderOpsEditPreview($id: String!, $input: CodOrderEditInput!) {
  codOrderEditPreview(id: $id, input: $input) { ${PREVIEW_FIELDS} } }`;
const STOPDESK_QUERY = `query OrderOpsStopdeskOptions($provinceCode: String!) {
  codOrderStopdeskOptions(provinceCode: $provinceCode) { codeOns name arabicName } }`;
/** The catalog's Admin API, read for the picker; the catalog's code is never imported (§3a.2). */
const PRODUCTS_QUERY = `query OrderOpsProductSearch($options: CatalogProductListInput) {
  catalogProducts(options: $options) { items { id title type status variants { id name sku price isHidden } } } }`;
const CREATE_MUTATION = `mutation OrderOpsCreateOrder($input: CreateCodOrderInput!, $idempotencyKey: String!) {
  createCodOrder(input: $input, idempotencyKey: $idempotencyKey) { ${PLACED_FIELDS} } }`;
const DUPLICATE_MUTATION = `mutation OrderOpsDuplicateOrder($id: String!, $input: DuplicateCodOrderInput!, $idempotencyKey: String!) {
  duplicateCodOrder(id: $id, input: $input, idempotencyKey: $idempotencyKey) { ${PLACED_FIELDS} } }`;
const EDIT_MUTATION = `mutation OrderOpsEditOrder($id: String!, $input: CodOrderEditInput!) {
  editCodOrder(id: $id, input: $input) { delta } }`;

/** The create form's live total in `scope`'s store; `enabled` is false while the form is incomplete. */
export function useOrderQuote(scope: StoreScope | null, input: object, enabled: boolean) {
  const query = storeQuery(
    ORDER_QUOTE_QUERY_KEY,
    scope,
    async () => (await api.query<{ readonly codOrderQuote: QuoteDto }>(QUOTE_QUERY, { input })).codOrderQuote,
    { input },
  );
  return useQuery({ ...query, enabled, retry: false });
}

/** An edit at today's prices; `enabled` is false while the form is incomplete. */
export function useEditPreview(scope: StoreScope | null, orderId: string, input: object, enabled: boolean) {
  const query = storeQuery(
    ORDER_EDIT_PREVIEW_QUERY_KEY,
    scope,
    async () =>
      (await api.query<{ readonly codOrderEditPreview: EditPreviewDto }>(EDIT_PREVIEW_QUERY, { id: orderId, input }))
        .codOrderEditPreview,
    { orderId, input },
  );
  return useQuery({ ...query, enabled, retry: false });
}

/** The duplicate form's start: the source order's buyer and cart and today's price of it. */
export function useDuplicatePrefill(scope: StoreScope | null, orderId: string | null) {
  const query = storeQuery(
    DUPLICATE_PREFILL_QUERY_KEY,
    scope,
    async () =>
      (await api.query<{ readonly codOrderDuplicatePrefill: PrefillDto }>(PREFILL_QUERY, { id: orderId }))
        .codOrderDuplicatePrefill,
    { orderId },
  );
  return useQuery({ ...query, enabled: orderId !== null, retry: false, staleTime: Number.POSITIVE_INFINITY });
}

/** The exchange's live price, credit and amounts in `scope`'s store; it writes nothing. */
export function useExchangeQuote(scope: StoreScope | null, orderId: string, body: object, enabled: boolean) {
  const query = storeQuery(
    EXCHANGE_QUOTE_QUERY_KEY,
    scope,
    () =>
      ordersSend<ExchangeQuoteDto>(
        orderRoute(RETURN_ROUTES.exchangeQuote, orderId),
        'POST',
        body,
        scope?.channelToken ?? '',
      ),
    { orderId, body },
  );
  return useQuery({ ...query, enabled, retry: false });
}

/** Places the exchange of order `id` once per `idempotencyKey`, at the quoted total and credit. */
export const placeExchange = (
  scope: StoreScope | null,
  id: string,
  body: object,
  idempotencyKey: string,
): Promise<PlacedOrderDto> => {
  const token = scope?.channelToken ?? null;
  return sendForStore(token, readRequestToken, () =>
    ordersSend<PlacedOrderDto>(orderRoute(RETURN_ROUTES.exchange, id), 'POST', body, {
      token: token ?? '',
      idempotencyKey,
    }),
  );
};

/** The communes of a wilaya for home delivery, from the public reference data. */
export function useCommunes(provinceCode: string) {
  return useQuery({
    queryKey: [...COMMUNES_QUERY_KEY, provinceCode],
    queryFn: async (): Promise<readonly CommuneDto[]> => {
      const response = await fetch(`${getApiBaseUrl()}${PROVINCE_BY_CODE_ENDPOINT}${provinceCode}`);
      if (!response.ok) throw new Error(`The communes of ${provinceCode} answered ${String(response.status)}`);
      return ((await response.json()) as Province).towns?.map(communeOf) ?? [];
    },
    enabled: provinceCode !== '',
    staleTime: Number.POSITIVE_INFINITY,
  });
}

const communeOf = ({ codeOns, name, arabicName }: Town): CommuneDto => ({ codeOns, name, arabicName });

/** The stop-desk communes of a wilaya the store offers. */
export function useStopdeskCommunes(scope: StoreScope | null, provinceCode: string, enabled: boolean) {
  const query = storeQuery(
    STOPDESK_QUERY_KEY,
    scope,
    async () =>
      (await api.query<{ readonly codOrderStopdeskOptions: readonly CommuneDto[] }>(STOPDESK_QUERY, { provinceCode }))
        .codOrderStopdeskOptions,
    { provinceCode },
  );
  return useQuery({ ...query, enabled: enabled && provinceCode !== '' });
}

/** Products of the store whose name or SKU matches `q`, with their variants. */
export function useProductSearch(scope: StoreScope | null, q: string) {
  const options = { q, take: PRODUCT_SEARCH_TAKE };
  const query = storeQuery(
    PRODUCT_SEARCH_QUERY_KEY,
    scope,
    async () =>
      (
        await api.query<{ readonly catalogProducts: { readonly items: readonly PickerProductDto[] } }>(PRODUCTS_QUERY, {
          options,
        })
      ).catalogProducts.items,
    options,
  );
  return useQuery({ ...query, enabled: q.trim() !== '' });
}

export function usePackOptions(scope: StoreScope | null, variantId: string) {
  const query = storeQuery(
    PACK_OPTIONS_QUERY_KEY,
    scope,
    () => ordersRequest<StorefrontPack>(`/catalog/packs/${variantId}/options`),
    { variantId },
  );
  return useQuery({ ...query, enabled: scope !== null, retry: false, staleTime: 0 });
}

/** Places a new order in `scope`'s store once per `idempotencyKey`. */
export const createOrder = async (
  scope: StoreScope | null,
  input: object,
  idempotencyKey: string,
): Promise<PlacedOrderDto> =>
  (await mutate<{ createCodOrder: PlacedOrderDto }>(scope, CREATE_MUTATION, { input, idempotencyKey })).createCodOrder;

/** Places a copy of order `id` once per `idempotencyKey`. */
export const duplicateOrder = async (
  scope: StoreScope | null,
  id: string,
  input: object,
  idempotencyKey: string,
): Promise<PlacedOrderDto> =>
  (await mutate<{ duplicateCodOrder: PlacedOrderDto }>(scope, DUPLICATE_MUTATION, { id, input, idempotencyKey }))
    .duplicateCodOrder;

/** Saves an edit when the re-price still equals the input's `expectedTotal`. */
export const editOrder = (scope: StoreScope | null, id: string, input: object): Promise<unknown> =>
  mutate(scope, EDIT_MUTATION, { id, input });
