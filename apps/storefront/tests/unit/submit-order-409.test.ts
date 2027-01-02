import type { PublicQuote, StorefrontCartQuoteBodyInput } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import type { FormState } from '../../src/checkout/form-state';
import { createLiveQuote, type LiveQuoteSnapshot, type QuoteClock } from '../../src/checkout/live-quote';
import type { OrderPostAnswer } from '../../src/checkout/order-submit.port';
import { buildCartQuoteBody } from '../../src/checkout/quote-request';
import { type SubmitDeps, submitOrder, type SubmitResult } from '../../src/checkout/submit-order';
import { acceptedOrderFixture, publicQuoteFixture } from '../support/storefront-fixtures';

const MINUTE = 60_000;
const SERVER_NOW = Date.parse('2026-11-28T10:00:00.000Z');
const LINES = [{ variantId: '6001', quantity: 2 }];
const META = { deviceId: '7c9e6679-7425-40de-944b-e07fc1f90ae7', pageMs: 42_000, formMs: 18_000 };
const TOKEN_LIFETIME = 15 * MINUTE;

const STATE: FormState = {
  values: {
    name: 'Test Buyer',
    phone: '0555123456',
    address: '',
    note: '',
    provinceCode: '16',
    commune: { townOns: '1601', isStopdesk: true, isHomeDelivery: true },
    deliveryType: 'home',
  },
  errors: {},
  requireAddress: false,
  submitted: false,
};

function bodyOf(state: FormState): StorefrontCartQuoteBodyInput {
  const body = buildCartQuoteBody(state.values, LINES, []);
  if (body === null) throw new Error('no body');
  return body;
}

/** A quote whose token the server issued at `issuedAt` for {@link TOKEN_LIFETIME}. */
const quoteIssuedAt = (issuedAt: number, overrides: Partial<PublicQuote>): PublicQuote =>
  publicQuoteFixture({ expiresAt: new Date(issuedAt + TOKEN_LIFETIME).toISOString(), ...overrides });

/** The public (new-buyer) quote the form holds before submit, received at `SERVER_NOW`. */
const publicHeld: LiveQuoteSnapshot = {
  status: 'ready',
  quote: quoteIssuedAt(SERVER_NOW, { quoteToken: 'token-public' }),
  body: bodyOf(STATE),
  receivedAt: SERVER_NOW,
  serverDate: new Date(SERVER_NOW).toUTCString(),
};

/** The returning buyer's history quote a 409 carries: a different total and its own token. */
const historyQuote = quoteIssuedAt(SERVER_NOW + MINUTE, { quoteToken: 'token-history', total: 5100 });

/** Deps whose clock reads `clock.at`, whose order post answers `posts` in turn, and whose re-quote is public. */
function depsWith(clock: { at: number }, posts: readonly OrderPostAnswer[]) {
  const requote = vi.fn<SubmitDeps['requote']>(() =>
    Promise.resolve({
      ok: true,
      quote: quoteIssuedAt(clock.at, { quoteToken: 'token-public-2' }),
      serverDate: new Date(clock.at).toUTCString(),
    }),
  );
  const answers = [...posts];
  const post = vi.fn<SubmitDeps['post']>(() => Promise.resolve(answers.shift() ?? { kind: 'failed' }));
  const deps: SubmitDeps = { requote, post, turnstileToken: () => Promise.resolve('turnstile'), now: () => clock.at };
  return { deps, requote, post };
}

/** The live quote's own snapshot after it adopts what a failed submit handed back, as the form does. */
function adoptedSnapshot(clock: { at: number }, result: SubmitResult): LiveQuoteSnapshot {
  if (result.ok || result.reason === 'throttled' || result.fresh === undefined) throw new Error('nothing to adopt');
  const timers: QuoteClock = { now: () => clock.at, setTimer: () => 0, clearTimer: () => undefined };
  const live = createLiveQuote({ fetch: vi.fn(), clock: timers, debounceMs: 0 });
  live.adopt(result.fresh.body, result.fresh.quote, result.fresh.serverDate);
  return live.snapshot();
}

/** Submits the public quote, takes the 409, lets the form adopt it, and re-submits a minute later. */
async function resubmitAfter409(serverDate: string | null) {
  const clock = { at: SERVER_NOW + MINUTE };
  const accepted: OrderPostAnswer = { kind: 'accepted', accepted: acceptedOrderFixture({ total: 5100 }) };
  const { deps, requote, post } = depsWith(clock, [{ kind: 'mismatch', quote: historyQuote, serverDate }, accepted]);
  const input = { state: STATE, lines: LINES, codes: [], meta: META };
  const first = await submitOrder(deps, { ...input, held: publicHeld, shownTotal: publicHeld.quote?.total ?? null });
  const held = adoptedSnapshot(clock, first);
  clock.at += MINUTE;
  const second = await submitOrder(deps, { ...input, held, shownTotal: held.quote?.total ?? null });
  return { first, second, requote, post };
}

describe('submit order after a 409 quote mismatch', () => {
  it('posts the 409 quote token on the re-submit, without a public re-quote', async () => {
    // Act
    const { first, second, requote, post } = await resubmitAfter409(new Date(SERVER_NOW + MINUTE).toUTCString());
    // Assert
    expect(first).toMatchObject({ ok: false, reason: 'total_changed' });
    expect(requote).not.toHaveBeenCalled();
    expect(post.mock.calls.map(([draft]) => draft.quoteToken)).toEqual(['token-public', 'token-history']);
    expect(second).toMatchObject({ ok: true, order: { status: 'placed', total: 5100 } });
  });

  it.each(['sold-out', 'too-few-left', 'not-available', 'pack-changed'] as const)(
    'says the line cannot be ordered, never that the total changed: %s',
    async (reason) => {
      const refused = publicQuoteFixture({
        available: false,
        quoteToken: null,
        expiresAt: null,
        total: 0,
        lineProblems: [{ variantId: '6001', reason }],
      });
      const { deps } = depsWith({ at: SERVER_NOW }, [{ kind: 'mismatch', quote: refused, serverDate: null }]);

      const result = await submitOrder(deps, {
        state: STATE,
        lines: LINES,
        codes: [],
        meta: META,
        held: publicHeld,
        shownTotal: publicHeld.quote?.total ?? null,
      });

      expect(result).toMatchObject({ ok: false, reason: 'unavailable', fresh: { quote: refused } });
    },
  );

  it('says so too when its own re-quote finds the line gone', async () => {
    const { deps, requote, post } = depsWith({ at: SERVER_NOW }, []);
    const refused = publicQuoteFixture({ available: false, quoteToken: null, total: 0 });
    requote.mockResolvedValue({ ok: true, quote: refused, serverDate: null });
    const held = { ...publicHeld, body: null };

    const result = await submitOrder(deps, {
      state: STATE,
      lines: LINES,
      codes: [],
      meta: META,
      held,
      shownTotal: 5600,
    });

    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(post).not.toHaveBeenCalled();
  });

  it('keeps the 409 quote fresh on the device clock when the 409 carried no Date', async () => {
    // Act
    const { second, requote, post } = await resubmitAfter409(null);
    // Assert
    expect(requote).not.toHaveBeenCalled();
    expect(post.mock.calls[1]?.[0].quoteToken).toBe('token-history');
    expect(second.ok).toBe(true);
  });

  it('re-quotes a 409 quote without a Date once its token nears expiry on the device clock', async () => {
    // Arrange: a 409 token that expires within the re-quote margin of its arrival.
    const clock = { at: SERVER_NOW + MINUTE };
    const shortLived = { ...historyQuote, expiresAt: new Date(clock.at + MINUTE / 2).toISOString() };
    const { deps, requote } = depsWith(clock, [{ kind: 'mismatch', quote: shortLived, serverDate: null }]);
    const input = { state: STATE, lines: LINES, codes: [], meta: META };
    const first = await submitOrder(deps, { ...input, held: publicHeld, shownTotal: publicHeld.quote?.total ?? null });
    const held = adoptedSnapshot(clock, first);
    // Act
    await submitOrder(deps, { ...input, held, shownTotal: held.quote?.total ?? null });
    // Assert
    expect(requote).toHaveBeenCalledTimes(1);
  });
});
