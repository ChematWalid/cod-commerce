'use client';

import { STOREFRONT_PAGE_PATHS } from '@cod/shared';
import { useCallback, useRef, useState } from 'react';
import { browserCartStorage, type CartLine, removeFromCart } from '../client/cart-store';
import { deviceIdOf } from './device-id';
import type { FormState } from './form-state';
import { browserSessionStorage, saveLastOrder } from './last-order';
import type { LiveQuote, LiveQuoteSnapshot } from './live-quote';
import { fetchCartQuote } from './quote-request';
import { relayOrderPort } from './relay-order-port';
import { type SubmitDeps, type SubmitFailure, submitOrder, type SubmitResult } from './submit-order';

/** Where a submit stands: none yet, in flight, or the reason the last one placed no order. */
export type SubmitStatus = 'idle' | 'submitting' | SubmitFailure;

/** What one submit reads from the form. */
export interface SubmitRequest {
  readonly mode: 'product' | 'checkout';
  readonly state: FormState;
  readonly lines: readonly CartLine[];
  readonly codes: readonly string[];
  readonly held: LiveQuoteSnapshot;
  readonly adopt: LiveQuote['adopt'];
}

function logSubmitFailure(event: string, error: unknown): void {
  const errorClass = error instanceof Error ? error.name : typeof error;
  console.warn(JSON.stringify({ level: 'warn', event, errorClass }));
}

/** A cart quote for submit; a call that throws (offline) is a failed quote, logged, so submit answers `failed`. */
async function requoteFor(fetchImpl: typeof fetch, body: Parameters<SubmitDeps['requote']>[0]) {
  try {
    return await fetchCartQuote(fetchImpl, body, new AbortController().signal);
  } catch (error) {
    logSubmitFailure('storefront.checkout.requote_failed', error);
    return { ok: false } as const;
  }
}

function browserSubmitDeps(): SubmitDeps {
  const fetchImpl = window.fetch.bind(window);
  const port = relayOrderPort(fetchImpl);
  return {
    requote: async (body) => requoteFor(fetchImpl, body),
    post: async (draft) => port.post(draft),
    now: () => Date.now(),
  };
}

/** After an accepted order: keep its number for the success page, empty the ordered cart lines, go to `/success`. */
function completeOrder(request: SubmitRequest, result: Extract<SubmitResult, { ok: true }>): void {
  const { accepted, quote } = result;
  saveLastOrder(browserSessionStorage(), { id: accepted.id, total: accepted.total, currency: quote.currency });
  const cart = browserCartStorage();
  if (request.mode === 'checkout' && cart !== null) {
    request.lines.forEach((line) => removeFromCart(cart, line.variantId));
  }
  window.location.assign(STOREFRONT_PAGE_PATHS.success);
}

/** The submit of the COD form: its status, the submit itself, and the first-input mark for `formMs`. */
export interface OrderSubmitter {
  readonly status: SubmitStatus;
  readonly submit: (request: SubmitRequest) => void;
  readonly markInput: () => void;
}

/**
 * Places the order through {@link submitOrder}. A quote submit obtained (a re-quote, a server 409) is adopted by the
 * form's live quote, so the summary shows it; a failure keeps the cart and the form as they are.
 */
export function useSubmitOrder(): OrderSubmitter {
  const firstInputAt = useRef<number | null>(null);
  const [status, setStatus] = useState<SubmitStatus>('idle');
  const markInput = useCallback(() => {
    firstInputAt.current ??= performance.now();
  }, []);
  const submit = useCallback((request: SubmitRequest) => {
    setStatus('submitting');
    const now = performance.now();
    const meta = {
      deviceId: deviceIdOf(browserCartStorage()),
      pageMs: now,
      formMs: firstInputAt.current === null ? 0 : now - firstInputAt.current,
    };
    const { state, lines, codes, held } = request;
    const input = { state, lines, codes, held, shownTotal: held.quote?.total ?? null, meta };
    submitOrder(browserSubmitDeps(), input).then(
      (result) => {
        if (result.ok) {
          completeOrder(request, result);
          return;
        }
        if (result.fresh !== undefined) request.adopt(result.fresh.body, result.fresh.quote, result.fresh.serverDate);
        setStatus(result.reason);
      },
      (error: unknown) => {
        logSubmitFailure('storefront.checkout.submit_failed', error);
        setStatus('failed');
      },
    );
  }, []);
  return { status, submit, markInput };
}
