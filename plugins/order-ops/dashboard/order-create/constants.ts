/** The create page's query parameter that starts it from an existing order (the detail's Duplicate action sends it). */
export const DUPLICATE_SEARCH_KEY = 'duplicate';
/** `?exchange=<id>`: an order in exchange for the goods of that one (the detail's Exchange action sends it). */
export const EXCHANGE_SEARCH_KEY = 'exchange';

/** `?phone=`: the buyer's phone a new order starts with (the customers page links it). */
export const PHONE_SEARCH_KEY = 'phone';

/** The `Page` ids of the create and edit pages, and the block ids later sessions may anchor to. */
export const ORDER_CREATE_PAGE_ID = 'order-ops-order-create';
export const ORDER_EDIT_PAGE_ID = 'order-ops-order-edit';
export const ORDER_FORM_BLOCK_IDS = {
  banner: 'order-form-banner',
  store: 'order-form-store',
  lines: 'order-form-lines',
  buyer: 'order-form-buyer',
  summary: 'order-form-summary',
} as const;

/** Query key prefixes; each store-bound one adds the store (`StoreScope`). */
export const ORDER_QUOTE_QUERY_KEY = ['order-ops', 'order-quote'] as const;
export const ORDER_EDIT_PREVIEW_QUERY_KEY = ['order-ops', 'order-edit-preview'] as const;
export const DUPLICATE_PREFILL_QUERY_KEY = ['order-ops', 'duplicate-prefill'] as const;
export const STOPDESK_QUERY_KEY = ['order-ops', 'stopdesk-options'] as const;
export const EXCHANGE_QUOTE_QUERY_KEY = ['order-ops', 'exchange-quote'] as const;
export const PRODUCT_SEARCH_QUERY_KEY = ['order-ops', 'order-product-search'] as const;
export const PACK_OPTIONS_QUERY_KEY = ['order-ops', 'pack-options'] as const;
/** The communes of a wilaya are public reference data, the same for every store. */
export const COMMUNES_QUERY_KEY = ['order-ops', 'communes'] as const;

/** The public wilaya detail with its communes (`GET /provinces/code/:code`). */
export const PROVINCE_BY_CODE_ENDPOINT = '/provinces/code/';

/** The phone the hint shows as an example; the hint isolates it so Arabic keeps its digit groups in order. */
export const PHONE_EXAMPLE = '0551 23 45 67';

/** How long the form waits after the last change before it asks the server for a total again. */
export const PRICING_DEBOUNCE_MS = 400;
/** Products one search answers with; the agent narrows by typing more. */
export const PRODUCT_SEARCH_TAKE = 10;
/** How long the product search waits after the last key. */
export const PRODUCT_SEARCH_DELAY_MS = 300;

/** The server lists this action for a caller who may type a delivery price (`orders.discount`). */
export const MANUAL_SHIPPING_ACTION = 'discount';
/** Marks a typed delivery price (the shared edit contract's `shippingPriceSource`). */
export const MANUAL_SHIPPING_SOURCE = 'manual';

/** `data-testid`s the browser spec and the evidence script look for. */
export const ORDER_FORM_SUBMIT_TEST_ID = 'order-form-submit';
export const ORDER_FORM_REASON_TEST_ID = 'order-form-submit-reason';
export const ORDER_FORM_TOTAL_TEST_ID = 'order-form-total';
export const ORDER_FORM_ERROR_TEST_ID = 'order-form-error';
export const ORDER_FORM_NO_PRICE_TODAY_TEST_ID = 'order-form-no-price-today';
export const ORDER_FORM_TOTAL_CHANGED_TEST_ID = 'order-form-total-changed';
export const ORDER_FORM_LINES_TEST_ID = 'order-form-lines-list';
export const ORDER_FORM_ADD_TEST_ID = 'order-form-add-products';
export const PACK_DIALOG_TEST_ID = 'order-form-pack-dialog';
export const PRODUCT_PICKER_TEST_ID = 'order-form-product-picker';
export const EXCHANGE_RETURNED_TEST_ID = 'order-form-exchange-returned';
export const DUPLICATE_BANNER_TEST_ID = 'order-form-duplicate-banner';
export const EDIT_BLOCKED_TEST_ID = 'order-edit-blocked';
