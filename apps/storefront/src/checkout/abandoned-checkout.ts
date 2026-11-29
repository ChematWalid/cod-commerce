import { abandonedCheckoutBodySchema, type AbandonedCheckoutBodyInput, STOREFRONT_RELAY_PATHS } from '@cod/shared';
import type { FormValues } from './form-state';
import type { QuoteLine } from './quote-request';

/*
 * The abandoned checkout send (D3422): once the form's name, phone, wilaya and commune are valid by the shared
 * contract, the form posts them with its cart, once per debounced change of those four fields. Best effort: a send
 * never blocks or fails the form, and the server keeps one row per device and phone (an upsert).
 */

/** The form values a send reads. The note never leaves the form: it belongs to the order alone. */
export type AbandonedFormValues = Pick<
  FormValues,
  'name' | 'phone' | 'address' | 'provinceCode' | 'commune' | 'deliveryType'
>;

/** One body to send and the four fields that decide whether it is new. */
export interface AbandonedSend {
  readonly body: AbandonedCheckoutBodyInput;
  /** The name, phone, wilaya and commune as sent: a change of these alone sends again. */
  readonly key: string;
}

/**
 * The send of the form, or `null` while the shared contract refuses it: no valid name, phone, wilaya or commune, or
 * no line. The contract decides validity, so the form holds no rule of its own (ADR 0017).
 */
export function abandonedSendOf(
  values: AbandonedFormValues,
  lines: readonly QuoteLine[],
  deviceId: string,
): AbandonedSend | null {
  if (values.provinceCode === null || values.commune === null) return null;
  const name = values.name.trim();
  const address = values.address.trim();
  const body: AbandonedCheckoutBodyInput = {
    deviceId,
    stopdesk: values.deliveryType === 'desk',
    orderClient: {
      name,
      phone: values.phone,
      provinceCode: values.provinceCode,
      townOns: values.commune.townOns,
      ...(address !== '' && { address }),
    },
    orderItems: lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
  };
  const parsed = abandonedCheckoutBodySchema.safeParse(body);
  if (!parsed.success) return null;
  const { orderClient } = parsed.data;
  return {
    body,
    key: JSON.stringify([orderClient.name, orderClient.phone, orderClient.provinceCode, orderClient.townOns]),
  };
}

function logAbandonedFailure(error?: unknown): void {
  const errorClass = error === undefined ? undefined : error instanceof Error ? error.name : typeof error;
  console.warn(JSON.stringify({ level: 'warn', event: 'storefront.checkout.abandoned_failed', errorClass }));
}

/** Posts one body to the same-origin relay; a refusal or a throw is logged, never raised. */
export function relayAbandonedPost(fetchImpl: typeof fetch): (body: AbandonedCheckoutBodyInput) => Promise<void> {
  return async (body) => {
    try {
      const response = await fetchImpl(STOREFRONT_RELAY_PATHS.abandoned, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(body),
      });
      if (!response.ok) logAbandonedFailure();
    } catch (error) {
      logAbandonedFailure(error);
    }
  };
}

/** What the sender schedules with; the browser's timers, or fake ones in tests. */
export interface AbandonedSenderDeps {
  readonly post: (body: AbandonedCheckoutBodyInput) => Promise<void>;
  readonly delayMs: number;
  readonly setTimer: (run: () => void, ms: number) => ReturnType<typeof setTimeout>;
  readonly clearTimer: (timer: ReturnType<typeof setTimeout>) => void;
}

/** The debounced sender of one form. */
export interface AbandonedSender {
  /** The form's current send, or `null` when there is none (or sending is paused, as during a submit). */
  update(send: AbandonedSend | null): void;
  /** Drops a pending send; used when the form goes away. */
  cancel(): void;
}

/**
 * Sends the latest send `delayMs` after the last change, and only when its four fields differ from the last send's.
 */
export function createAbandonedSender(deps: AbandonedSenderDeps): AbandonedSender {
  let pending: ReturnType<typeof setTimeout> | null = null;
  let lastKey: string | null = null;
  const cancel = (): void => {
    if (pending !== null) deps.clearTimer(pending);
    pending = null;
  };
  return {
    update(send) {
      cancel();
      if (send === null || send.key === lastKey) return;
      pending = deps.setTimer(() => {
        pending = null;
        lastKey = send.key;
        void deps.post(send.body);
      }, deps.delayMs);
    },
    cancel,
  };
}
