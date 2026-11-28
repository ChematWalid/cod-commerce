import {
  type PublicOrderDraftInput,
  type PublicQuote,
  publicOrderDraftSchema,
  quoteRequestOfDraft,
  type StorefrontCartQuoteBodyInput,
  storefrontCartQuoteBodySchema,
} from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import type { FormState, FormValues } from '../../src/checkout/form-state';
import type { LiveQuoteSnapshot, QuoteAnswer } from '../../src/checkout/live-quote';
import type { OrderPostAnswer } from '../../src/checkout/order-submit.port';
import { buildCartQuoteBody } from '../../src/checkout/quote-request';
import { type SubmitDeps, type SubmitInput, submitOrder } from '../../src/checkout/submit-order';
import { publicQuoteFixture } from '../support/storefront-fixtures';

const MINUTE = 60_000;
const SERVER_NOW = Date.parse('2026-11-28T10:00:00.000Z');
const LINES = [{ variantId: '6001', quantity: 2 }];
const META = { deviceId: '7c9e6679-7425-40de-944b-e07fc1f90ae7', pageMs: 42_000, formMs: 18_000 };
const ACCEPTED = { id: 'mock-1', status: 'pending', total: 5600, shippingPrice: 600, subtotal: 5000, discountTotal: 0 };

function formState(overrides: Partial<FormValues> = {}): FormState {
  const values: FormValues = {
    name: 'Test Buyer',
    phone: '0555123456',
    address: '',
    note: '',
    provinceCode: '16',
    commune: { townOns: '1601', isStopdesk: true, isHomeDelivery: true },
    deliveryType: 'home',
    ...overrides,
  };
  return { values, errors: {}, requireAddress: false };
}

const bodyOf = (state: FormState): StorefrontCartQuoteBodyInput => {
  const body = buildCartQuoteBody(state.values, LINES, []);
  if (body === null) throw new Error('no body');
  return body;
};

/** A token issued at `SERVER_NOW` for 15 minutes, held since `receivedAt` on the device clock. */
function held(body: StorefrontCartQuoteBodyInput, receivedAt = SERVER_NOW): LiveQuoteSnapshot {
  return {
    status: 'ready',
    quote: publicQuoteFixture({ expiresAt: new Date(SERVER_NOW + 15 * MINUTE).toISOString() }),
    body,
    receivedAt,
    serverDate: new Date(SERVER_NOW).toUTCString(),
  };
}

const answer = (quote: PublicQuote): QuoteAnswer => ({ ok: true, quote, serverDate: new Date().toUTCString() });

function depsWith(overrides: { requote?: QuoteAnswer; post?: OrderPostAnswer; now?: number } = {}) {
  const requote = vi.fn<SubmitDeps['requote']>(() =>
    Promise.resolve(overrides.requote ?? answer(publicQuoteFixture({ quoteToken: 'token-2' }))),
  );
  const post = vi.fn<SubmitDeps['post']>(() =>
    Promise.resolve(overrides.post ?? { kind: 'accepted', accepted: { ...ACCEPTED, status: 'pending' } }),
  );
  const deps: SubmitDeps = { requote, post, now: () => overrides.now ?? SERVER_NOW + MINUTE };
  return { deps, requote, post };
}

function input(state: FormState, heldQuote: LiveQuoteSnapshot): SubmitInput {
  return { state, lines: LINES, codes: [], held: heldQuote, shownTotal: heldQuote.quote?.total ?? null, meta: META };
}

const postedDraft = (post: ReturnType<typeof depsWith>['post']): PublicOrderDraftInput => {
  const draft = post.mock.calls[0]?.[0];
  if (draft === undefined) throw new Error('nothing posted');
  return draft;
};

describe('submit order', () => {
  it('posts the held token when the form still matches its quote', async () => {
    const state = formState();
    const { deps, requote, post } = depsWith();
    const result = await submitOrder(deps, input(state, held(bodyOf(state))));
    expect(result.ok).toBe(true);
    expect(requote).not.toHaveBeenCalled();
    expect(postedDraft(post).quoteToken).toBe('token-fixture');
  });

  it('re-quotes a phone typed after the last answer, then posts the new token', async () => {
    // Arrange: the held quote priced the cart before the phone was valid.
    const state = formState();
    const { deps, requote, post } = depsWith();
    // Act
    const result = await submitOrder(deps, input(state, held(bodyOf(formState({ phone: '0555' })))));
    // Assert
    expect(result.ok).toBe(true);
    expect(requote.mock.calls[0]?.[0]).toMatchObject({ phone: '+213555123456' });
    expect(postedDraft(post)).toMatchObject({ quoteToken: 'token-2', orderClient: { phone: '+213555123456' } });
  });

  it('re-quotes after the commune changed', async () => {
    const before = formState({ commune: { townOns: '1602', isStopdesk: true, isHomeDelivery: true } });
    const { deps, requote } = depsWith();
    await submitOrder(deps, input(formState(), held(bodyOf(before))));
    expect(requote.mock.calls[0]?.[0]).toMatchObject({ destination: { townOns: '1601' } });
  });

  it.each([-10 * MINUTE, 10 * MINUTE])(
    'neither re-quotes nor posts a stale token on a %d ms device skew',
    async (skew) => {
      // Arrange: received a minute ago on a skewed device clock, so the token has 14 minutes left.
      const state = formState();
      const fresh = depsWith({ now: SERVER_NOW + skew + MINUTE });
      const late = depsWith({ now: SERVER_NOW + skew + 14.5 * MINUTE });
      // Act
      await submitOrder(fresh.deps, input(state, held(bodyOf(state), SERVER_NOW + skew)));
      await submitOrder(late.deps, input(state, held(bodyOf(state), SERVER_NOW + skew)));
      // Assert
      expect(fresh.requote).not.toHaveBeenCalled();
      expect(late.requote).toHaveBeenCalledTimes(1);
      expect(postedDraft(late.post).quoteToken).toBe('token-2');
    },
  );

  it('re-quotes a token near its expiry', async () => {
    const state = formState();
    const { deps, requote, post } = depsWith({ now: SERVER_NOW + 14.5 * MINUTE });
    await submitOrder(deps, input(state, held(bodyOf(state))));
    expect(requote).toHaveBeenCalledTimes(1);
    expect(postedDraft(post).quoteToken).toBe('token-2');
  });

  it('stops with total_changed and the new quote when the re-quoted total differs, posting nothing', async () => {
    // Arrange
    const changed = publicQuoteFixture({ quoteToken: 'token-2', total: 6100 });
    const { deps, post } = depsWith({ requote: answer(changed), now: SERVER_NOW + 14.5 * MINUTE });
    const state = formState();
    // Act
    const result = await submitOrder(deps, input(state, held(bodyOf(state))));
    // Assert
    expect(result).toMatchObject({ ok: false, reason: 'total_changed', fresh: { quote: { total: 6100 } } });
    expect(post).not.toHaveBeenCalled();
  });

  it('stops with total_changed and the server quote on a 409', async () => {
    const serverQuote = publicQuoteFixture({ quoteToken: 'token-3', total: 6100 });
    const { deps } = depsWith({ post: { kind: 'mismatch', quote: serverQuote } });
    const state = formState();
    const result = await submitOrder(deps, input(state, held(bodyOf(state))));
    expect(result).toEqual({
      ok: false,
      reason: 'total_changed',
      fresh: { body: bodyOf(state), quote: serverQuote, serverDate: null },
    });
  });

  it.each<[string, { requote?: QuoteAnswer; post?: OrderPostAnswer; now?: number }]>([
    ['the order post fails', { post: { kind: 'failed' } }],
    ['the re-quote fails', { requote: { ok: false }, now: SERVER_NOW + 14.5 * MINUTE }],
  ])('answers failed when %s', async (_name, overrides) => {
    const state = formState();
    const { deps } = depsWith(overrides);
    expect(await submitOrder(deps, input(state, held(bodyOf(state))))).toMatchObject({ ok: false, reason: 'failed' });
  });

  it.each<[string, FormState, OrderPostAnswer | undefined]>([
    ['an incomplete form', formState({ name: '' }), undefined],
    ['a server refusal', formState(), { kind: 'refused' }],
  ])('answers invalid for %s', async (_name, state, post) => {
    const { deps } = depsWith(post === undefined ? {} : { post });
    expect(await submitOrder(deps, input(state, held(bodyOf(formState()))))).toMatchObject({ reason: 'invalid' });
  });

  it('builds a draft whose quote request is the body of the token quote', async () => {
    // Arrange
    const state = formState({ deliveryType: 'desk', address: ' 12 rue des Oliviers ', note: '' });
    const body = { ...bodyOf(state), codes: ['WELCOME'] };
    const { deps, post } = depsWith();
    // Act
    await submitOrder(deps, { ...input(state, held(body)), codes: ['WELCOME'] });
    // Assert
    const draft = publicOrderDraftSchema.parse(postedDraft(post));
    expect(quoteRequestOfDraft(draft)).toEqual(storefrontCartQuoteBodySchema.parse(body));
    expect(draft).toMatchObject({ ...META, overweightFeeShown: 0, orderClient: { address: '12 rue des Oliviers' } });
    expect(draft.orderClient).not.toHaveProperty('note');
  });
});
