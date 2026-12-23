import { STOREFRONT_RELAY_PATHS, type StorefrontClientEvent } from '@cod/shared';

/** The log events the api counts (#554), by the name it counts them under. */
const REPORTED: Readonly<Record<string, StorefrontClientEvent>> = {
  'storefront.checkout.order_failed': 'order_failed',
  'storefront.checkout.submit_failed': 'submit_failed',
  'storefront.checkout.quote_failed': 'quote_failed',
  'storefront.checkout.requote_failed': 'quote_failed',
  'storefront.checkout.abandoned_failed': 'abandoned_failed',
  'storefront.visitors.send_failed': 'send_failed',
};

/** Best effort, from a browser only, and only the event's name; its own failure is not reported. */
function reportToApi(event: string): void {
  const reported = REPORTED[event];
  if (reported === undefined || typeof window === 'undefined') return;
  const init: RequestInit = { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true };
  try {
    void window
      .fetch(STOREFRONT_RELAY_PATHS.clientEvents, { ...init, body: JSON.stringify({ event: reported }) })
      .catch(() => undefined);
  } catch {
    // A browser without fetch must not break the step that failed.
  }
}

/** What a log line may say about a thrown value: its class name, never its message, which can quote buyer data. */
export function errorClassOf(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

/** Logs one warning line `{ level, event, errorClass }`; `errorClass` is left out when there is no error. */
export function logClientIssue(event: string, error?: unknown): void {
  const errorClass = error === undefined ? undefined : errorClassOf(error);
  console.warn(JSON.stringify({ level: 'warn', event, errorClass }));
  reportToApi(event);
}
