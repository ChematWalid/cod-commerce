'use client';

import type { StorefrontCartQuoteBodyInput } from '@cod/shared';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { QUOTE_DEBOUNCE_MS } from './constants';
import { createLiveQuote, type LiveQuote, type LiveQuoteSnapshot, type QuoteClock } from './live-quote';
import { fetchCartQuote } from './quote-request';

const browserClock: QuoteClock = {
  now: () => Date.now(),
  setTimer: (run, ms) => window.setTimeout(run, ms),
  clearTimer: (handle) => {
    window.clearTimeout(handle as number);
  },
};

function browserLiveQuote(): LiveQuote {
  return createLiveQuote({
    fetch: async (body, signal) => fetchCartQuote(window.fetch.bind(window), body, signal),
    clock: browserClock,
    debounceMs: QUOTE_DEBOUNCE_MS,
  });
}

/** The live quote the form shows, ways to ask again (after a failed call, or for the same body), and a way to hold submit's quote. */
export interface LiveQuoteView {
  readonly snapshot: LiveQuoteSnapshot;
  readonly retry: () => void;
  readonly askAgain: () => void;
  readonly adopt: LiveQuote['adopt'];
}

/**
 * The live quote of `body` (debounced, latest answer wins); `null` holds no quote. The machine skips a body equal to
 * the last one, so a new object with the same content each render asks nothing.
 */
export function useLiveQuote(body: StorefrontCartQuoteBodyInput | null): LiveQuoteView {
  const [live] = useState(browserLiveQuote);
  const snapshot = useSyncExternalStore(live.subscribe, live.snapshot, live.snapshot);
  useEffect(() => {
    live.request(body);
  }, [live, body]);
  useEffect(() => live.cancel, [live]);
  return { snapshot, retry: live.retry, askAgain: live.askAgain, adopt: live.adopt };
}
