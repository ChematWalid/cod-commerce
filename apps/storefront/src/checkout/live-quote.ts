import { cartRefusalOf, type PublicQuote, type StorefrontCartQuoteBodyInput } from '@cod/shared';
import { logClientIssue } from '../log/client-issue';

/** The timers the machine runs on; the browser passes `window`'s, tests a clock they advance by hand. */
export interface QuoteClock {
  now(): number;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

/** One cart-quote call: the public quote and the server's `Date` header, or a failure (refused, unreadable). */
export type QuoteAnswer =
  { readonly ok: true; readonly quote: PublicQuote; readonly serverDate: string | null } | { readonly ok: false };

/** Asks for one quote; `signal` aborts it when a newer body supersedes it. */
export type QuoteFetch = (body: StorefrontCartQuoteBodyInput, signal: AbortSignal) => Promise<QuoteAnswer>;

/** `idle` before any body, `loading` while a newer body waits or is in flight, `failed` after a failed call. */
export type LiveQuoteStatus = 'idle' | 'loading' | 'ready' | 'failed';

/** What the form shows: the last quote, the body that produced it, and when it arrived (local and server clocks). */
export interface LiveQuoteSnapshot {
  readonly status: LiveQuoteStatus;
  readonly quote: PublicQuote | null;
  readonly body: StorefrontCartQuoteBodyInput | null;
  /** `clock.now()` when the quote arrived. */
  readonly receivedAt: number | null;
  /** The answer's `Date` header, so token freshness is measured on the server clock (D3315). */
  readonly serverDate: string | null;
}

/** A debounced quote that always shows the answer to the latest body. */
export interface LiveQuote {
  /**
   * Asks for a quote of `body` after the debounce; `null` clears the quote. The same body twice asks once, unless
   * the last call failed: then it asks again.
   */
  readonly request: (body: StorefrontCartQuoteBodyInput | null) => void;
  /** Asks again for the last body after a failed call; does nothing otherwise. */
  readonly retry: () => void;
  readonly askAgain: () => void;
  /**
   * Holds `quote`, which answered `body`, as if this machine had asked for it (submit's re-quote or a server 409,
   * D3315): the pending call is dropped and the same body is not asked again.
   */
  readonly adopt: (body: StorefrontCartQuoteBodyInput, quote: PublicQuote, serverDate: string | null) => void;
  readonly snapshot: () => LiveQuoteSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  /** Drops the pending timer and aborts the call in flight; the machine stays usable. */
  readonly cancel: () => void;
}

export interface LiveQuoteDeps {
  readonly fetch: QuoteFetch;
  readonly clock: QuoteClock;
  readonly debounceMs: number;
}

const IDLE: LiveQuoteSnapshot = { status: 'idle', quote: null, body: null, receivedAt: null, serverDate: null };

/** The machine behind {@link createLiveQuote}; its methods are bound, so React can take them as callbacks. */
class LiveQuoteMachine implements LiveQuote {
  private readonly listeners = new Set<() => void>();
  private state = IDLE;
  private requestedKey: string | null = null;
  private requestedBody: StorefrontCartQuoteBodyInput | null = null;
  private timer: unknown = null;
  private inFlight: AbortController | null = null;
  /** Bumped by every call and cancel: an answer whose call number is not the current one is stale. */
  private sequence = 0;

  private readonly deps: LiveQuoteDeps;

  constructor(deps: LiveQuoteDeps) {
    this.deps = deps;
  }

  readonly snapshot = (): LiveQuoteSnapshot => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly request = (body: StorefrontCartQuoteBodyInput | null): void => {
    const key = body === null ? null : JSON.stringify(body);
    // A failed call leaves the key set; asking again for the same body is the buyer's way to retry it.
    if (key === this.requestedKey && this.state.status !== 'failed') return;
    this.requestedKey = key;
    this.requestedBody = body;
    this.stop();
    if (body === null) {
      this.publish(IDLE);
      return;
    }
    if (this.state.status !== 'loading') this.publish({ ...this.state, status: 'loading' });
    this.timer = this.deps.clock.setTimer(() => {
      this.fire(body);
    }, this.deps.debounceMs);
  };

  readonly retry = (): void => {
    if (this.state.status !== 'failed') return;
    this.request(this.requestedBody);
  };

  readonly askAgain = (): void => {
    if (this.state.status === 'loading') return;
    this.requestedKey = null;
    this.request(this.requestedBody);
  };

  readonly adopt = (body: StorefrontCartQuoteBodyInput, quote: PublicQuote, serverDate: string | null): void => {
    this.stop();
    this.requestedKey = JSON.stringify(body);
    this.requestedBody = body;
    this.publish({ status: 'ready', quote, body, receivedAt: this.deps.clock.now(), serverDate });
  };

  readonly cancel = (): void => {
    this.stop();
    this.requestedKey = null;
    this.requestedBody = null;
  };

  private publish(next: LiveQuoteSnapshot): void {
    this.state = next;
    this.listeners.forEach((listener) => {
      listener();
    });
  }

  private stop(): void {
    if (this.timer !== null) this.deps.clock.clearTimer(this.timer);
    this.timer = null;
    this.inFlight?.abort();
    this.inFlight = null;
    this.sequence += 1;
  }

  private fire(body: StorefrontCartQuoteBodyInput): void {
    this.timer = null;
    this.inFlight?.abort();
    const controller = new AbortController();
    this.inFlight = controller;
    this.sequence += 1;
    const call = this.sequence;
    this.deps.fetch(body, controller.signal).then(
      (answer) => {
        this.settle(call, body, answer);
      },
      (error: unknown) => {
        if (call === this.sequence) logClientIssue('storefront.checkout.quote_failed', error);
        this.settle(call, body, { ok: false });
      },
    );
  }

  private settle(call: number, body: StorefrontCartQuoteBodyInput, answer: QuoteAnswer): void {
    if (call !== this.sequence) return;
    this.inFlight = null;
    if (!answer.ok) {
      this.publish({ ...this.state, status: 'failed' });
      return;
    }
    const { quote, serverDate } = answer;
    this.publish({ status: 'ready', quote, body, receivedAt: this.deps.clock.now(), serverDate });
  }
}

/**
 * The live quote of the COD form (ADR 0017: every amount the buyer sees comes from it). Each new body waits
 * `debounceMs`, then aborts the call in flight and asks; an answer to anything but the latest call is dropped, so a
 * slow early answer can never replace a newer one.
 */
export function createLiveQuote(deps: LiveQuoteDeps): LiveQuote {
  return new LiveQuoteMachine(deps);
}

/** Why the form cannot be submitted yet, as a message the buyer sees. */
export type QuoteNotice = 'notDelivered' | 'unavailable' | 'chooseAgain' | 'quoteFailed';

/** Whether the held quote allows submitting, and the notice to show when it does not. */
export interface QuoteVerdict {
  readonly canSubmit: boolean;
  readonly notice: QuoteNotice | null;
}

/**
 * The verdict on a live quote: a failed call, a product no longer sold, or a place the store does not deliver to
 * block the submit with a notice; a pending or unsigned quote blocks it silently. Before a wilaya is chosen there is
 * no delivery notice.
 */
export function quoteVerdict(snapshot: LiveQuoteSnapshot): QuoteVerdict {
  const { status, quote, body } = snapshot;
  if (status === 'failed') return { canSubmit: false, notice: 'quoteFailed' };
  if (quote === null) return { canSubmit: false, notice: null };
  if (!quote.available) {
    return { canSubmit: false, notice: cartRefusalOf(quote.lineProblems) === 'pack' ? 'chooseAgain' : 'unavailable' };
  }
  const hasDestination = body?.destination !== undefined && body.destination !== null;
  if (!hasDestination) return { canSubmit: false, notice: null };
  if (!quote.delivery.resolved) return { canSubmit: false, notice: 'notDelivered' };
  return { canSubmit: status === 'ready' && quote.quoteToken !== null, notice: null };
}

/**
 * Whether the verdict refuses this order outright (a place not delivered to, a product gone, a failed call): the
 * summary then shows no total to pay. A verdict that only waits (a pending quote, no wilaya yet) refuses nothing.
 */
export function quoteRefusesOrder(verdict: QuoteVerdict): boolean {
  return !verdict.canSubmit && verdict.notice !== null;
}
