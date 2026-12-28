import { publicQuoteSchema, STOREFRONT_RELAY_PATHS, storefrontCartQuoteBodySchema } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { type FormValues } from '../../src/checkout/form-state';
import { buildCartQuoteBody, fetchCartQuote, withStopdesk } from '../../src/checkout/quote-request';
import type { CartLine } from '../../src/client/cart-store';
import { publicQuoteFixture } from '../support/storefront-fixtures';

const LINES = [{ variantId: '6001', quantity: 2 }];

function values(overrides: Partial<FormValues> = {}): FormValues {
  return {
    name: 'Amina B.',
    phone: '',
    address: '',
    note: '',
    provinceCode: '16',
    commune: { townOns: '1601', isStopdesk: true, isHomeDelivery: true },
    deliveryType: 'home',
    ...overrides,
  };
}

describe('cart quote request builder', () => {
  it('omits a half-typed phone', () => {
    // Act
    const body = buildCartQuoteBody(values({ phone: '0551' }), LINES, []);
    // Assert
    expect(body).not.toBeNull();
    expect(body).not.toHaveProperty('phone');
  });

  it('sends a valid phone in E.164', () => {
    // Act
    const body = buildCartQuoteBody(values({ phone: '05 51 23 45 67' }), LINES, []);
    // Assert
    expect(body?.phone).toBe('+213551234567');
  });

  it('never carries a price, a channel or a store', () => {
    // Act
    const body = buildCartQuoteBody(values({ phone: '0551234567' }), LINES, ['SUMMER']);
    // Assert
    expect(Object.keys(body ?? {}).sort()).toEqual(['codes', 'destination', 'lines', 'phone']);
    expect(Object.keys(body?.lines[0] ?? {}).sort()).toEqual(['quantity', 'variantId']);
    expect(storefrontCartQuoteBodySchema.safeParse(body).success).toBe(true);
  });

  it('sends what is in a pack, and nothing of what the cart shows for it', () => {
    const contents = [{ variantId: '71', quantity: 2 }];
    const packed = [{ name: 'Cap', variantLabel: 'Red', quantity: 2 }];
    const line: CartLine = { variantId: '6001', quantity: 1, contents, packed };
    // Act
    const body = buildCartQuoteBody(values(), [line], []);
    // Assert
    expect(body?.lines).toEqual([{ variantId: '6001', quantity: 1, contents }]);
  });

  it('sends the destination with the chosen method and commune', () => {
    // Act
    const body = buildCartQuoteBody(values({ deliveryType: 'desk' }), LINES, []);
    // Assert
    expect(body?.destination).toEqual({ provinceCode: '16', townOns: '1601', stopdesk: true });
  });

  it('sends no destination before a wilaya is chosen and no body without lines', () => {
    // Act
    const noWilaya = buildCartQuoteBody(values({ provinceCode: null, commune: null }), LINES, []);
    const noLines = buildCartQuoteBody(values(), [], []);
    // Assert
    expect(noWilaya).not.toHaveProperty('destination');
    expect(noLines).toBeNull();
  });

  it('flips only the delivery method for the other radio price', () => {
    // Arrange
    const body = buildCartQuoteBody(values({ phone: '0551234567' }), LINES, ['A']);
    // Act
    const other = body === null ? null : withStopdesk(body, true);
    // Assert
    expect(other).toEqual({ ...body, destination: { provinceCode: '16', townOns: '1601', stopdesk: true } });
  });
});

describe('cart quote fetch', () => {
  it('posts the body same-origin and reads the quote and the server date', async () => {
    // Arrange
    const quote = publicQuoteFixture();
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Promise.resolve(Response.json(quote, { headers: { Date: 'Sat, 28 Nov 2026 10:00:00 GMT' } })),
    );
    const body = buildCartQuoteBody(values(), LINES, []);
    // Act
    const answer = body === null ? null : await fetchCartQuote(fetchImpl, body, new AbortController().signal);
    // Assert
    expect(answer).toEqual({
      ok: true,
      quote: publicQuoteSchema.parse(quote),
      serverDate: 'Sat, 28 Nov 2026 10:00:00 GMT',
    });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(STOREFRONT_RELAY_PATHS.cartQuote);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual(body);
  });

  it('answers a failure for a refused call or a body that is not a public quote', async () => {
    // Arrange
    const refused = vi.fn<typeof fetch>(async () => Promise.resolve(Response.json({ code: 'x' }, { status: 400 })));
    const garbage = vi.fn<typeof fetch>(async () => Promise.resolve(Response.json({ total: 'free' })));
    const body = { lines: LINES };
    const { signal } = new AbortController();
    // Act
    const answers = [await fetchCartQuote(refused, body, signal), await fetchCartQuote(garbage, body, signal)];
    // Assert
    expect(answers).toEqual([{ ok: false }, { ok: false }]);
  });
});
