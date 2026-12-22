import type { PermissionKey } from '@cod/shared';

/** The `Page` id of the order page, so later blocks (the upsell panel) attach to it. */
export const ORDER_DETAIL_PAGE_ID = 'order-ops-order-detail';

/** Block ids of the order page; a block of another task anchors `before`/`after` one of these. */
export const ORDER_DETAIL_BLOCK_IDS = {
  header: 'order-detail-header',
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
/** Every read of one order: a write refetches them all. */
export const ORDER_QUERY_KEYS = [
  ORDER_DETAIL_QUERY_KEY,
  ORDER_TIMELINE_QUERY_KEY,
  ORDER_COMMENTS_QUERY_KEY,
  CLIENT_HISTORY_QUERY_KEY,
  ORDER_OFFER_OPTIONS_QUERY_KEY,
] as const;

/** `data-testid`s the browser spec and the evidence script look for. */
export const ORDER_DETAIL_NOT_FOUND_TEST_ID = 'order-detail-not-found';
export const ORDER_DETAIL_ERROR_TEST_ID = 'order-detail-error';
export const ORDER_DISPATCH_TEST_ID = 'order-ops-detail-dispatch';
export const ORDER_CONFIRM_TEST_ID = 'order-detail-confirm';
export const ORDER_MORE_ACTIONS_TEST_ID = 'order-detail-more-actions';
export const ORDER_ITEMS_TEST_ID = 'order-detail-items-table';
export const ORDER_TIMELINE_TEST_ID = 'order-detail-timeline-list';
export const ORDER_COMMENT_INPUT_TEST_ID = 'order-detail-comment-input';
export const ORDER_BUYER_TEST_ID = 'order-detail-buyer-card';
export const ORDER_BAN_TEST_ID = 'order-detail-ban';
export const ORDER_STANDING_TEST_ID = 'order-detail-standing';
export const ORDER_UPSELL_TEST_ID = 'order-detail-upsell';
export const ORDER_MISSING_FIELDS_TEST_ID = 'order-detail-missing-fields';

/** The permissions the page shows controls for; the server checks each again. */
export const COMMENT_PERMISSION_KEY: PermissionKey = 'orders.comment';
export const COMMENT_DELETE_PERMISSION_KEY: PermissionKey = 'orders.comments.delete';
