/** The hex digits of a uuid. */
const HEX = '0123456789abcdef';
/** The uuid v4 layout: `x` is any hex digit, `y` the variant digit (8, 9, a or b). */
const UUID_V4_LAYOUT = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
/** The variant digits a uuid v4 allows at `y`. */
const UUID_VARIANT_DIGITS = '89ab';

/**
 * A fresh uuid v4 per call: the order draft's `deviceId` must be a uuid (`publicOrderDraftSchema`), and a new one per
 * iteration keeps each submit in its own (store, device) bucket.
 *
 * @param {() => number} random a source of numbers in [0, 1)
 * @returns {string}
 */
export function uuidV4(random = Math.random) {
  return UUID_V4_LAYOUT.replace(/[xy]/g, (slot) => {
    const digits = slot === 'x' ? HEX : UUID_VARIANT_DIGITS;
    return digits[Math.floor(random() * digits.length)] ?? '0';
  });
}

/**
 * A synthetic mobile number per iteration, `05` and eight digits, so each submit is a distinct buyer.
 *
 * @param {number} iteration the k6 global iteration number
 */
export function syntheticPhone(iteration) {
  return `05${String(iteration % 1e8).padStart(8, '0')}`;
}

/**
 * The body of one cart quote (`storefrontCartQuoteBodySchema`) for a single unit of the hot variant, home delivery.
 *
 * @param {string} variantId
 * @param {{ provinceCode: string, townOns: string }} place the delivery wilaya code and commune ONS code
 * @param {string} phone the buyer phone, so the quote reads the buyer history like a real checkout
 */
export function cartQuoteBody(variantId, place, phone) {
  return {
    lines: [{ variantId, quantity: 1 }],
    destination: { provinceCode: place.provinceCode, townOns: place.townOns, stopdesk: false },
    phone,
    codes: [],
  };
}

/**
 * The order draft (`publicOrderDraftSchema`) of one quote: the quote's exact cart, a synthetic buyer and a fresh uuid
 * device id. No Turnstile token: intake records `TURNSTILE_MISSING` and accepts it (D3413).
 *
 * @param {string} quoteToken the signed token of the cart quote
 * @param {ReturnType<typeof cartQuoteBody>} quoteBody the request that quote answered
 * @param {number} iteration the k6 global iteration number, unique per submit
 */
export function intakeBody(quoteToken, quoteBody, iteration) {
  const { destination } = quoteBody;
  return {
    quoteToken,
    stopdesk: destination.stopdesk,
    codes: quoteBody.codes,
    deviceId: uuidV4(),
    pageMs: 30000,
    formMs: 15000,
    overweightFeeShown: 0,
    orderClient: {
      name: `Load test ${String(iteration)}`,
      phone: quoteBody.phone,
      provinceCode: destination.provinceCode,
      townOns: destination.townOns,
    },
    orderItems: quoteBody.lines,
  };
}

/**
 * How one intake answer counts (D3410, D3424): `placed` (201 with an order number), `held` (201 with `track: null`,
 * the expected answer once the (store, IP) and store buckets fill: k6 posts from one origin IP without the edge),
 * `spooled` (202), anything else `unexpected`. The api never answers 429 on intake.
 *
 * @param {number} status
 * @param {unknown} body the parsed JSON body, or null
 * @returns {'placed' | 'held' | 'spooled' | 'unexpected'}
 */
export function intakeOutcomeOf(status, body) {
  if (status === 202) return 'spooled';
  if (status !== 201 || typeof body !== 'object' || body === null || !('track' in body)) return 'unexpected';
  return body.track === null ? 'held' : 'placed';
}
