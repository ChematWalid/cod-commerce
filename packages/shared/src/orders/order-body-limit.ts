import { INT_COLUMN_MAX } from '../catalog/constants';
import { MONEY_MAX_DZD } from '../catalog/money';
import { ATTRIBUTION_FIELD_MAX, TURNSTILE_TOKEN_MAX } from '../intake/constants';
import type { PublicOrderDraftInput } from '../intake/order-draft';
import { INTAKE_API_ROUTES } from '../intake/routes';
import {
  MAX_CODE_INPUT_LENGTH,
  MAX_PHONE_INPUT_LENGTH,
  MAX_QUOTE_CODES,
  MAX_QUOTE_LINES,
  MAX_QUOTE_TOKEN_LENGTH,
  TOWN_ONS_MAX_LENGTH,
} from '../pricing/constants';
import { MAX_ORDER_UNITS } from '../pricing/pack-contents';
import { RETURN_ROUTES } from '../returns/api';
import {
  BUYER_ADDRESS_MAX,
  BUYER_NAME_MAX,
  BUYER_NOTE_MAX,
  FBP_MAX_LENGTH,
  ORDER_TIMING_MAX_MS,
  USER_AGENT_MAX_LENGTH,
} from '../storefront/checkout-constants';
import { STOREFRONT_API_ROUTES } from '../storefront/routes';

const UTF8_BYTES_PER_CHARACTER = 3;
const WIDEST_ID = String(INT_COLUMN_MAX);
const bytesOf = (value: object): number => JSON.stringify(value).length;

/** Every field of the largest body but its lines: a storefront order's, whose token outweighs what the others add. */
const FIELDS_WITHOUT_TEXT = {
  quoteToken: '',
  stopdesk: false,
  codes: Array.from({ length: MAX_QUOTE_CODES }, () => ''),
  deviceId: '00000000-0000-0000-0000-000000000000',
  pageMs: ORDER_TIMING_MAX_MS,
  formMs: ORDER_TIMING_MAX_MS,
  fbp: '',
  overweightFeeShown: MONEY_MAX_DZD,
  orderClient: { name: '', phone: '', provinceCode: '16', townOns: '', address: '', note: '' },
  orderItems: [],
  attribution: {
    utmSource: '',
    utmMedium: '',
    utmCampaign: '',
    utmContent: '',
    utmTerm: '',
    referrer: '',
    adId: '',
  },
  turnstileToken: '',
  userAgent: '',
} satisfies Required<PublicOrderDraftInput>;

const ASCII_CHARACTERS = MAX_QUOTE_TOKEN_LENGTH + TURNSTILE_TOKEN_MAX + TOWN_ONS_MAX_LENGTH;
const TYPED_CHARACTERS =
  MAX_QUOTE_CODES * MAX_CODE_INPUT_LENGTH +
  BUYER_NAME_MAX +
  MAX_PHONE_INPUT_LENGTH +
  BUYER_ADDRESS_MAX +
  BUYER_NOTE_MAX +
  FBP_MAX_LENGTH +
  USER_AGENT_MAX_LENGTH +
  Object.keys(FIELDS_WITHOUT_TEXT.attribution).length * ATTRIBUTION_FIELD_MAX;

const COMMA = 1;
const LINE_BYTES =
  bytesOf({ variantId: WIDEST_ID, productId: WIDEST_ID, quantity: MAX_ORDER_UNITS, contents: [] }) + COMMA;
const PACKED_UNIT_BYTES = bytesOf({ variantId: WIDEST_ID, quantity: 1 }) + COMMA;

/** Largest JSON body with order lines: a variant in a pack is at least one of the order's {@link MAX_ORDER_UNITS}. */
export const ORDER_BODY_LIMIT_BYTES =
  bytesOf(FIELDS_WITHOUT_TEXT) +
  ASCII_CHARACTERS +
  TYPED_CHARACTERS * UTF8_BYTES_PER_CHARACTER +
  MAX_QUOTE_LINES * LINE_BYTES +
  MAX_ORDER_UNITS * PACKED_UNIT_BYTES;

const ROUTES_WITH_ORDER_LINES = [
  STOREFRONT_API_ROUTES.cartQuote,
  INTAKE_API_ROUTES.orders,
  INTAKE_API_ROUTES.abandoned,
  '/orders',
  '/orders/quote',
  '/orders/:id/duplicate',
  '/orders/:id/edit',
  '/orders/:id/edit-preview',
  '/orders/:id/reprice-preview',
  RETURN_ROUTES.exchangeQuote,
  RETURN_ROUTES.exchange,
].map((route) => new RegExp(`^${route.replace(':id', '[^/]+')}$`));

/** Whether the api route of `url` takes order lines, so its body may reach {@link ORDER_BODY_LIMIT_BYTES}. */
export function carriesOrderLines(url: string): boolean {
  const [pathname = ''] = url.split('?');
  return ROUTES_WITH_ORDER_LINES.some((route) => route.test(pathname));
}
