/** How long the form waits after the last change before asking for a quote: one request per pause, not per key. */
export const QUOTE_DEBOUNCE_MS = 400;

/** The element id of the COD form; "Order now" on the product page scrolls to it. */
export const COD_FORM_ID = 'cod-form';

/**
 * The least time a held quote token must have left to be posted; under it submit re-quotes first (D3315). It covers
 * the post and the api's own check.
 */
export const REQUOTE_MARGIN_MS = 60_000;

/** The `localStorage` key of this browser's device id, sent with every order draft. */
export const DEVICE_ID_STORAGE_KEY = 'cod.device.v1';

/** The `sessionStorage` key of the last accepted order, which the success page shows. */
export const LAST_ORDER_STORAGE_KEY = 'cod.lastOrder';
