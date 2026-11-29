/** How long the form waits after the last change before asking for a quote: one request per pause, not per key. */
export const QUOTE_DEBOUNCE_MS = 400;

/**
 * How long the form waits after the last change of its name, phone, wilaya or commune before it sends the abandoned
 * checkout (D3422): one send per pause in typing, well under the api's 30 per minute.
 */
export const ABANDONED_DEBOUNCE_MS = 2_000;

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

/** The `sessionStorage` key of the attribution captured from this session's landing URL (D3420). */
export const ATTRIBUTION_STORAGE_KEY = 'cod.attribution.v1';

/** The landing URL's query parameters copied into a draft's attribution, by attribution field (D3420). */
export const ATTRIBUTION_QUERY_FIELDS = {
  utmSource: 'utm_source',
  utmMedium: 'utm_medium',
  utmCampaign: 'utm_campaign',
  utmContent: 'utm_content',
  utmTerm: 'utm_term',
} as const;

/** The ad platforms' click-id parameters, in the order the first present one becomes the attribution's `adId`. */
export const AD_ID_QUERY_PARAMS: readonly string[] = ['fbclid', 'ttclid', 'gclid', 'snapclid'];

/**
 * How long a submit waits for a Turnstile token from the challenge frame (UI limit, D3415). Past it the order goes
 * without one, the in-app webview case, and the server records `TURNSTILE_MISSING` (D3413).
 */
export const TURNSTILE_WAIT_MS = 4_000;
