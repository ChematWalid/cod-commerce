'use client';

import { useEffect, useMemo, useRef } from 'react';
import { browserCartStorage } from '../client/cart-store';
import {
  type AbandonedFormValues,
  type AbandonedSender,
  abandonedSendOf,
  createAbandonedSender,
  relayAbandonedPost,
} from './abandoned-checkout';
import { ABANDONED_DEBOUNCE_MS } from './constants';
import { deviceIdOf } from './device-id';
import type { QuoteLine } from './quote-request';

function browserSender(): AbandonedSender {
  return createAbandonedSender({
    post: relayAbandonedPost(window.fetch.bind(window)),
    delayMs: ABANDONED_DEBOUNCE_MS,
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (timer) => {
      clearTimeout(timer);
    },
  });
}

/**
 * Sends the form's abandoned checkout (D3422), debounced, once its name, phone, wilaya and commune are valid, and again
 * when they or the contents of its packs change. `active` is false while an order is being submitted, so no send races the order's conversion.
 */
export function useAbandonedCheckout(values: AbandonedFormValues, lines: readonly QuoteLine[], active: boolean): void {
  const sender = useRef<AbandonedSender | null>(null);
  const { name, phone, address, provinceCode, commune, deliveryType } = values;
  const formValues = useMemo(
    () => ({ name, phone, address, provinceCode, commune, deliveryType }),
    [name, phone, address, provinceCode, commune, deliveryType],
  );
  useEffect(() => {
    sender.current ??= browserSender();
    const send = active ? abandonedSendOf(formValues, lines, deviceIdOf(browserCartStorage())) : null;
    sender.current.update(send);
  }, [formValues, lines, active]);
  useEffect(
    () => () => {
      sender.current?.cancel();
    },
    [],
  );
}
