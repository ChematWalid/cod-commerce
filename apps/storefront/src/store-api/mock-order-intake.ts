import {
  type PublicOrderAccepted,
  type PublicOrderDraft,
  publicOrderDraftSchema,
  type PublicQuote,
  publicQuoteSchema,
  QUOTE_MISMATCH_CODE,
  quoteRequestOfDraft,
} from '@cod/shared';
import {
  MOCK_INVALID_ORDER_CODE,
  MOCK_MISMATCH_TOKEN,
  MOCK_ORDER_ID_PREFIX,
  ORDER_CREATED_STATUS,
  RELAY_STATUS,
} from './constants';

/** What the mock reads: a cart quote of the draft's cart, and an id maker. */
export interface MockIntakeDeps {
  /** Asks the api's cart quote for `body` (JSON text), signed for the host's store. */
  requote(body: string): Promise<Response>;
  newId(): string;
}

const json = (status: number, body: unknown): Response => Response.json(body, { status });

/**
 * The local stand-in of the api's order intake until P3.S4 (D3309), answering like the api would so the relay maps
 * it unchanged: a draft that is not a {@link publicOrderDraftSchema} is 400 with a code only; otherwise the draft's
 * cart is quoted again and the answer is 201 with that quote's totals and lines, `track: null` and a `mock-` id.
 * Nothing is persisted. A cart
 * the fresh quote cannot order (unavailable, undelivered, unsigned) and the test token `mismatch` answer 409 with the
 * fresh quote, for the "total changed" path. The handler calls it only after
 * reading `ORDER_SUBMIT_MODE` for this order, which refuses `mock` outside development and test (D3309).
 */
export async function mockOrderIntake(bodyText: string, deps: MockIntakeDeps): Promise<Response> {
  const draft = publicOrderDraftSchema.safeParse(JSON.parse(bodyText));
  if (!draft.success) return json(RELAY_STATUS.badRequest, { code: MOCK_INVALID_ORDER_CODE });
  const upstream = await deps.requote(JSON.stringify(quoteRequestOfDraft(draft.data)));
  if (!upstream.ok) return upstream;
  const quote = publicQuoteSchema.safeParse(await upstream.json());
  if (!quote.success) return new Response(null, { status: RELAY_STATUS.badGateway });
  const orderable = quote.data.available && quote.data.delivery.resolved && quote.data.quoteToken !== null;
  if (draft.data.quoteToken === MOCK_MISMATCH_TOKEN || !orderable) {
    return json(RELAY_STATUS.conflict, { code: QUOTE_MISMATCH_CODE, quote: quote.data });
  }
  return json(ORDER_CREATED_STATUS, acceptedOf(`${MOCK_ORDER_ID_PREFIX}${deps.newId()}`, draft.data, quote.data));
}

/** The 201 the live intake would send for `quote`, without an order number: the mock places nothing. */
function acceptedOf(id: string, draft: PublicOrderDraft, quote: PublicQuote): PublicOrderAccepted {
  return {
    id,
    status: 'pending',
    total: quote.total,
    shippingPrice: quote.delivery.price,
    subtotal: quote.subtotal,
    discountTotal: quote.discountTotal,
    discounts: quote.discounts.map(({ offerId, amount, code }) => ({ offerId, amount, code })),
    orderClient: draft.orderClient,
    orderItems: quote.lines.map(({ variantId, quantity, unitPrice, totalPrice }) => ({
      variantId,
      quantity,
      unitPrice,
      totalPrice,
    })),
    track: null,
  };
}
