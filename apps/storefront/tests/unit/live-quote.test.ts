import type { PublicQuote, StorefrontCartQuoteBodyInput } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { QUOTE_DEBOUNCE_MS } from '../../src/checkout/constants';
import {
  createLiveQuote,
  type LiveQuoteSnapshot,
  type QuoteAnswer,
  type QuoteClock,
  type QuoteFetch,
  quoteRefusesOrder,
  quoteVerdict,
} from '../../src/checkout/live-quote';
import { publicQuoteFixture, quoteWithDelivery } from '../support/storefront-fixtures';

/** A clock whose timers run only when the test advances it. */
function fakeClock(): QuoteClock & { advance(ms: number): void } {
  let now = 0;
  let timers: { at: number; run: () => void; id: number }[] = [];
  let nextId = 0;
  return {
    now: () => now,
    setTimer(run, ms) {
      nextId += 1;
      timers.push({ at: now + ms, run, id: nextId });
      return nextId;
    },
    clearTimer(handle) {
      timers = timers.filter((timer) => timer.id !== handle);
    },
    advance(ms) {
      now += ms;
      const due = timers.filter((timer) => timer.at <= now);
      timers = timers.filter((timer) => timer.at > now);
      due.forEach((timer) => {
        timer.run();
      });
    },
  };
}

/** A fetch whose answers the test releases one by one. */
function deferredFetch() {
  const pending: { body: StorefrontCartQuoteBodyInput; signal: AbortSignal; resolve: (a: QuoteAnswer) => void }[] = [];
  const fetch = vi.fn<QuoteFetch>(
    async (body, signal) =>
      new Promise((resolve) => {
        pending.push({ body, signal, resolve });
      }),
  );
  return { fetch, pending };
}

const flush = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

const body = (quantity: number): StorefrontCartQuoteBodyInput => ({ lines: [{ variantId: '6001', quantity }] });
const answer = (quote: PublicQuote): QuoteAnswer => ({ ok: true, quote, serverDate: 'Sat, 28 Nov 2026 10:00:00 GMT' });

describe('live quote machine', () => {
  it('fires one request after the debounce when the quantity changes', () => {
    // Arrange
    const clock = fakeClock();
    const { fetch } = deferredFetch();
    const live = createLiveQuote({ fetch, clock, debounceMs: QUOTE_DEBOUNCE_MS });
    // Act
    live.request(body(1));
    clock.advance(QUOTE_DEBOUNCE_MS - 1);
    live.request(body(2));
    clock.advance(QUOTE_DEBOUNCE_MS - 1);
    const before = fetch.mock.calls.length;
    clock.advance(1);
    // Assert
    expect(before).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0]).toEqual(body(2));
    expect(live.snapshot().status).toBe('loading');
  });

  it('drops a slow first answer that arrives after the second', async () => {
    // Arrange
    const clock = fakeClock();
    const { fetch, pending } = deferredFetch();
    const live = createLiveQuote({ fetch, clock, debounceMs: QUOTE_DEBOUNCE_MS });
    live.request(body(1));
    clock.advance(QUOTE_DEBOUNCE_MS);
    live.request(body(2));
    clock.advance(QUOTE_DEBOUNCE_MS);
    const second = publicQuoteFixture({ total: 9999 });
    // Act
    pending[1]?.resolve(answer(second));
    await flush();
    pending[0]?.resolve(answer(publicQuoteFixture({ total: 1 })));
    await flush();
    // Assert
    expect(pending[0]?.signal.aborted).toBe(true);
    expect(live.snapshot()).toMatchObject({ status: 'ready', quote: second, body: body(2), receivedAt: 800 });
    expect(live.snapshot().serverDate).toBe('Sat, 28 Nov 2026 10:00:00 GMT');
  });

  it('sends nothing again for the same body', () => {
    // Arrange
    const clock = fakeClock();
    const { fetch } = deferredFetch();
    const live = createLiveQuote({ fetch, clock, debounceMs: QUOTE_DEBOUNCE_MS });
    live.request(body(1));
    clock.advance(QUOTE_DEBOUNCE_MS);
    // Act
    live.request({ lines: [{ variantId: '6001', quantity: 1 }] });
    clock.advance(QUOTE_DEBOUNCE_MS);
    // Assert
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('tells subscribers and reports a failed call', async () => {
    // Arrange
    const clock = fakeClock();
    const { fetch, pending } = deferredFetch();
    const live = createLiveQuote({ fetch, clock, debounceMs: QUOTE_DEBOUNCE_MS });
    const listener = vi.fn();
    live.subscribe(listener);
    live.request(body(1));
    clock.advance(QUOTE_DEBOUNCE_MS);
    // Act
    pending[0]?.resolve({ ok: false });
    await flush();
    // Assert
    expect(listener).toHaveBeenCalled();
    expect(quoteVerdict(live.snapshot())).toEqual({ canSubmit: false, notice: 'quoteFailed' });
  });

  it('asks again for the same body after a failed call', async () => {
    // Arrange
    const clock = fakeClock();
    const { fetch, pending } = deferredFetch();
    const live = createLiveQuote({ fetch, clock, debounceMs: QUOTE_DEBOUNCE_MS });
    live.request(body(1));
    clock.advance(QUOTE_DEBOUNCE_MS);
    pending[0]?.resolve({ ok: false });
    await flush();
    // Act
    live.request(body(1));
    clock.advance(QUOTE_DEBOUNCE_MS);
    pending[1]?.resolve(answer(publicQuoteFixture()));
    await flush();
    // Assert
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1]?.[0]).toEqual(body(1));
    expect(live.snapshot().status).toBe('ready');
  });

  it('retries the last body after a failed call', async () => {
    // Arrange
    const clock = fakeClock();
    const { fetch, pending } = deferredFetch();
    const live = createLiveQuote({ fetch, clock, debounceMs: QUOTE_DEBOUNCE_MS });
    live.request(body(3));
    clock.advance(QUOTE_DEBOUNCE_MS);
    pending[0]?.resolve({ ok: false });
    await flush();
    // Act
    live.retry();
    const status = live.snapshot().status;
    clock.advance(QUOTE_DEBOUNCE_MS);
    // Assert
    expect(status).toBe('loading');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1]?.[0]).toEqual(body(3));
  });

  it('does not retry a call that has not failed', async () => {
    // Arrange
    const clock = fakeClock();
    const { fetch, pending } = deferredFetch();
    const live = createLiveQuote({ fetch, clock, debounceMs: QUOTE_DEBOUNCE_MS });
    live.request(body(1));
    clock.advance(QUOTE_DEBOUNCE_MS);
    pending[0]?.resolve(answer(publicQuoteFixture()));
    await flush();
    // Act
    live.retry();
    clock.advance(QUOTE_DEBOUNCE_MS);
    // Assert
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(live.snapshot().status).toBe('ready');
  });
});

describe('live quote adopting a submit quote', () => {
  it('holds the adopted quote, drops the call in flight and asks nothing for the same body', async () => {
    // Arrange: a call for body(2) is in flight when submit brings its own quote of body(2).
    const clock = fakeClock();
    const { fetch, pending } = deferredFetch();
    const live = createLiveQuote({ fetch, clock, debounceMs: QUOTE_DEBOUNCE_MS });
    live.request(body(2));
    clock.advance(QUOTE_DEBOUNCE_MS);
    const adopted = publicQuoteFixture({ total: 6100 });
    // Act
    live.adopt(body(2), adopted, 'Sat, 28 Nov 2026 10:05:00 GMT');
    pending[0]?.resolve(answer(publicQuoteFixture({ total: 1 })));
    await flush();
    live.request(body(2));
    clock.advance(QUOTE_DEBOUNCE_MS);
    // Assert
    expect(pending[0]?.signal.aborted).toBe(true);
    expect(live.snapshot()).toEqual({
      status: 'ready',
      quote: adopted,
      body: body(2),
      receivedAt: QUOTE_DEBOUNCE_MS,
      serverDate: 'Sat, 28 Nov 2026 10:05:00 GMT',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('quote verdict', () => {
  const ready = (quote: PublicQuote): LiveQuoteSnapshot => ({
    status: 'ready',
    quote,
    body: { lines: [{ variantId: '6001', quantity: 1 }], destination: { provinceCode: '16', stopdesk: false } },
    receivedAt: 0,
    serverDate: null,
  });

  it('refuses submit when the delivery is unresolved', () => {
    // Act
    const verdict = quoteVerdict(ready(quoteWithDelivery({ resolved: false, fee: 0, price: 0 })));
    // Assert
    expect(verdict).toEqual({ canSubmit: false, notice: 'notDelivered' });
  });

  it.each([
    [['pack-changed'], 'chooseAgain'],
    [['choice-needed', 'pack-changed'], 'chooseAgain'],
    [['pack-changed', 'sold-out'], 'unavailable'],
    [['too-many-units'], 'unavailable'],
  ] as const)('a quote refused for %j reads as %s', (reasons, notice) => {
    const lineProblems = reasons.map((reason) => ({ variantId: '6001', reason }));

    expect(quoteVerdict(ready(publicQuoteFixture({ available: false, quoteToken: null, lineProblems })))).toEqual({
      canSubmit: false,
      notice,
    });
  });

  it('refuses submit when a product is unavailable', () => {
    // Act
    const verdict = quoteVerdict(ready(publicQuoteFixture({ available: false, quoteToken: null })));
    // Assert
    expect(verdict).toEqual({ canSubmit: false, notice: 'unavailable' });
  });

  it('allows submit for a resolved, available, signed quote', () => {
    // Act
    const verdict = quoteVerdict(ready(publicQuoteFixture()));
    // Assert
    expect(verdict).toEqual({ canSubmit: true, notice: null });
  });

  it('shows no delivery notice before a wilaya is chosen', () => {
    // Arrange
    const snapshot = { ...ready(quoteWithDelivery({ resolved: false })), body: { lines: [] } };
    // Act
    const verdict = quoteVerdict(snapshot);
    // Assert
    expect(verdict).toEqual({ canSubmit: false, notice: null });
  });
});

describe('quote refusing the order', () => {
  it('refuses the order when the verdict blocks it with a notice', () => {
    // Act
    const refused = (['notDelivered', 'unavailable', 'quoteFailed'] as const).map((notice) =>
      quoteRefusesOrder({ canSubmit: false, notice }),
    );
    // Assert
    expect(refused).toEqual([true, true, true]);
  });

  it('does not refuse the order while the verdict only waits (pending quote, no wilaya yet) or allows it', () => {
    // Act
    const waiting = quoteRefusesOrder({ canSubmit: false, notice: null });
    const allowed = quoteRefusesOrder({ canSubmit: true, notice: null });
    // Assert
    expect(waiting).toBe(false);
    expect(allowed).toBe(false);
  });
});
