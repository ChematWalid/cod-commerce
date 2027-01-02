import type { OrderDetailAcceptance, PermissionKey } from '@cod/shared';

/** The `Page` id of the order page, so later blocks (the upsell panel) attach to it. */
export const ORDER_DETAIL_PAGE_ID = 'order-ops-order-detail';

/** Block ids of the order page; a block of another task anchors `before`/`after` one of these. */
export const ORDER_DETAIL_BLOCK_IDS = {
  header: 'order-detail-header',
  acceptance: 'order-detail-acceptance',
  exchange: 'order-detail-exchange',
  foundParcel: 'order-detail-found-parcel',
  items: 'order-detail-items',
  upsell: 'order-detail-upsell',
  totals: 'order-detail-totals',
  timeline: 'order-detail-timeline',
  comments: 'order-detail-comments',
  shipment: 'order-detail-shipment',
  buyer: 'order-detail-buyer',
  info: 'order-detail-info',
  assignment: 'order-detail-assignment',
  customFields: 'order-detail-custom-fields',
} as const;

/** Query key prefixes; the store-bound ones add the store (`StoreScope`), the detail adds the order id. */
export const ORDER_DETAIL_QUERY_KEY = ['order-ops', 'order-detail'] as const;
export const ORDER_TIMELINE_QUERY_KEY = ['order-ops', 'order-timeline'] as const;
export const ORDER_COMMENTS_QUERY_KEY = ['order-ops', 'order-comments'] as const;
export const CLIENT_HISTORY_QUERY_KEY = ['order-ops', 'client-history'] as const;
export const ORDER_OFFER_OPTIONS_QUERY_KEY = ['order-ops', 'offer-options'] as const;
export const CUSTOM_FIELD_DEFINITIONS_QUERY_KEY = ['order-ops', 'custom-field-definitions'] as const;
export const RETURNABLE_QUERY_KEY = ['order-ops', 'returnable'] as const;
export const EXCHANGE_PREFILL_QUERY_KEY = ['order-ops', 'exchange-prefill'] as const;
export const EXCHANGE_RETURN_QUERY_KEY = ['order-ops', 'exchange-return'] as const;
export const ACCEPTANCE_QUERY_KEY = ['order-ops', 'acceptance'] as const;
export const ACCEPTANCE_QUOTE_QUERY_KEY = ['order-ops', 'acceptance-quote'] as const;
export const ORDER_STOCK_QUERY_KEY = ['order-ops', 'order-stock'] as const;
export const ACCEPTANCE_CARD_TEXT_IDS: Readonly<
  Record<Exclude<OrderDetailAcceptance['kind'], 'kept-everything'>, { readonly title: string; readonly body: string }>
> = {
  'partly-accepted': { title: 'order-ops.acceptance-card-title', body: 'order-ops.acceptance-card-partly' },
  'paid-on-return': { title: 'order-ops.acceptance-card-paid-title', body: 'order-ops.acceptance-card-paid' },
  'back-unpaid': { title: 'order-ops.acceptance-card-unpaid-title', body: 'order-ops.acceptance-card-unpaid' },
};
/** Every read of one order: a write refetches them all. The exchange prefill is not one: it backs an open form. */
export const ORDER_QUERY_KEYS = [
  ORDER_DETAIL_QUERY_KEY,
  ORDER_TIMELINE_QUERY_KEY,
  ORDER_COMMENTS_QUERY_KEY,
  CLIENT_HISTORY_QUERY_KEY,
  ORDER_OFFER_OPTIONS_QUERY_KEY,
  RETURNABLE_QUERY_KEY,
  ORDER_STOCK_QUERY_KEY,
] as const;

/** The returns page (the returns plugin's), opened on one return with `?returnId=`. */
export const RETURNS_PAGE_PATH = '/tracking/returns';

/** `data-testid`s the browser spec and the evidence script look for. */
export const ORDER_DETAIL_NOT_FOUND_TEST_ID = 'order-detail-not-found';
export const ORDER_DETAIL_ERROR_TEST_ID = 'order-detail-error';
export const ORDER_DISPATCH_TEST_ID = 'order-ops-detail-dispatch';
export const UNMARK_SPAM_ACTION = 'unmark_spam';
export const ORDER_CONFIRM_TEST_ID = 'order-detail-confirm';
export const ORDER_MORE_ACTIONS_TEST_ID = 'order-detail-more-actions';
export const ORDER_ITEMS_TEST_ID = 'order-detail-items-table';
export const LINE_STOCK_TEST_ID = 'order-detail-line-stock';
export const ORDER_TIMELINE_TEST_ID = 'order-detail-timeline-list';
export const ORDER_COMMENT_INPUT_TEST_ID = 'order-detail-comment-input';
export const ORDER_BUYER_TEST_ID = 'order-detail-buyer-card';
export const ORDER_BAN_TEST_ID = 'order-detail-ban';
export const ORDER_STANDING_TEST_ID = 'order-detail-standing';
export const ORDER_UPSELL_TEST_ID = 'order-detail-upsell';
export const ORDER_MISSING_FIELDS_TEST_ID = 'order-detail-missing-fields';

export const FOUND_PARCEL_CARD_TEST_ID = 'order-found-parcel-card';
export const EXCHANGE_CARD_TEST_ID = 'order-exchange-card';
export const EXCHANGE_MONEY_TEST_ID = 'order-exchange-money';
export const EXCHANGE_CONFLICT_TEST_ID = 'order-exchange-conflict';
export const GOODS_BACK_DIALOG_TEST_ID = 'order-goods-back';
export const ACCEPTANCE_DIALOG_TEST_ID = 'order-acceptance';
export const ACCEPTANCE_CARD_TEST_ID = 'order-acceptance-card';
export const PAID_IN_FULL_TEST_ID = 'order-paid-in-full';
export const MENU_BLOCKED_TEST_ID = 'order-menu-blocked';

/** The permissions the page shows controls for; the server checks each again. */
export const RECORD_ACCEPTANCE_PERMISSION_KEY: PermissionKey = 'orders.acceptance.record';
export const CORRECT_ACCEPTANCE_PERMISSION_KEY: PermissionKey = 'orders.acceptance.correct';
export const OPEN_RETURN_PERMISSION_KEY: PermissionKey = 'orders.returns.create';
export const SEE_RETURNS_PERMISSION_KEY: PermissionKey = 'orders.returns.view';
export const SEE_REFUNDS_PERMISSION_KEY: PermissionKey = 'finance.refunds.view';
export const COMMENT_PERMISSION_KEY: PermissionKey = 'orders.comment';
export const COMMENT_DELETE_PERMISSION_KEY: PermissionKey = 'orders.comments.delete';
