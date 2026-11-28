import {
  orderQuoteMismatchSchema,
  publicOrderAcceptedSchema,
  type PublicOrderDraftInput,
  QUOTE_MISMATCH_CODE,
} from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { MOCK_INVALID_ORDER_CODE, MOCK_MISMATCH_TOKEN } from '../../src/store-api/constants';
import { mockOrderIntake, type MockIntakeDeps } from '../../src/store-api/mock-order-intake';
import { publicQuoteFixture } from '../support/storefront-fixtures';

const DRAFT: PublicOrderDraftInput = {
  quoteToken: 'token-fixture',
  stopdesk: false,
  codes: ['WELCOME'],
  deviceId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  pageMs: 42_000,
  formMs: 18_000,
  overweightFeeShown: 0,
  orderClient: { name: 'Test Buyer', phone: '0555123456', provinceCode: '16', townOns: '1601' },
  orderItems: [{ variantId: '6001', quantity: 2 }],
};

function depsWith(overrides: Partial<MockIntakeDeps> = {}) {
  const requote = vi.fn<MockIntakeDeps['requote']>(() => Promise.resolve(Response.json(publicQuoteFixture())));
  const deps: MockIntakeDeps = { requote, newId: () => 'abc', ...overrides };
  return { deps, requote };
}

const send = (draft: unknown, deps: MockIntakeDeps): Promise<Response> => mockOrderIntake(JSON.stringify(draft), deps);

describe('mock order intake', () => {
  it('accepts a valid draft with the totals and lines of a fresh quote of its cart and no number', async () => {
    // Arrange
    const { deps, requote } = depsWith();
    // Act
    const response = await send(DRAFT, deps);
    // Assert
    expect(response.status).toBe(201);
    const accepted = publicOrderAcceptedSchema.parse(await response.json());
    expect(accepted).toEqual({
      id: 'mock-abc',
      status: 'pending',
      total: 5600,
      shippingPrice: 600,
      subtotal: 5000,
      discountTotal: 0,
      discounts: [],
      orderClient: { name: 'Test Buyer', phone: '+213555123456', provinceCode: '16', townOns: '1601' },
      orderItems: [{ variantId: '6001', quantity: 2, unitPrice: 2500, totalPrice: 5000 }],
      track: null,
    });
    expect(JSON.parse(requote.mock.calls[0]?.[0] ?? '')).toEqual({
      lines: [{ variantId: '6001', quantity: 2 }],
      destination: { provinceCode: '16', townOns: '1601', stopdesk: false },
      phone: '+213555123456',
      codes: ['WELCOME'],
    });
  });

  it.each<[string, PublicOrderDraftInput]>([
    ['a landline', { ...DRAFT, orderClient: { ...DRAFT.orderClient, phone: '0251234567' } }],
    ['an empty token', { ...DRAFT, quoteToken: '' }],
  ])('refuses %s with 400 and a code only, before any quote', async (_name, draft) => {
    const { deps, requote } = depsWith();
    const response = await send(draft, deps);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: MOCK_INVALID_ORDER_CODE });
    expect(requote).not.toHaveBeenCalled();
  });

  it('refuses a draft without a token with 400', async () => {
    const withoutToken = Object.fromEntries(Object.entries(DRAFT).filter(([key]) => key !== 'quoteToken'));
    const response = await send(withoutToken, depsWith().deps);
    expect(response.status).toBe(400);
  });

  it('answers the test token with 409 and the fresh quote', async () => {
    const response = await send({ ...DRAFT, quoteToken: MOCK_MISMATCH_TOKEN }, depsWith().deps);
    expect(response.status).toBe(409);
    const mismatch = orderQuoteMismatchSchema.parse(await response.json());
    expect(mismatch.code).toBe(QUOTE_MISMATCH_CODE);
    expect(mismatch.quote.total).toBe(5600);
  });

  it('answers 409 with the fresh quote when the cart can no longer be delivered', async () => {
    const undelivered = publicQuoteFixture({ quoteToken: null, expiresAt: null });
    const { deps } = depsWith({ requote: () => Promise.resolve(Response.json(undelivered)) });
    const response = await send(DRAFT, deps);
    expect(response.status).toBe(409);
    expect(orderQuoteMismatchSchema.parse(await response.json()).quote.quoteToken).toBeNull();
  });

  it('passes on a refusal of the quote of its cart', async () => {
    const refusal = Response.json({ code: 'pricing.invalid-request' }, { status: 400 });
    const { deps } = depsWith({ requote: () => Promise.resolve(refusal) });
    expect((await send(DRAFT, deps)).status).toBe(400);
  });

  it('answers 502 when the quote of its cart is not a public quote', async () => {
    const { deps } = depsWith({ requote: () => Promise.resolve(Response.json({ total: 'free' })) });
    expect((await send(DRAFT, deps)).status).toBe(502);
  });
});
