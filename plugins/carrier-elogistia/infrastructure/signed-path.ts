import type { CarrierAccountView } from '@cod/shared';

/** The endpoints whose documents call the key `key`; for the others it is `apiKey`. */
const SHORT_KEY: ReadonlySet<string> = new Set(['getOrders', 'getMunicipalities', 'getShippingCost', 'getAgences']);

/**
 * An address of the API with its parameters and the account's key, which the carrier takes in the query only. It holds a
 * credential: give it to the platform's client, which neither logs, reports nor keeps it in clear, and to nothing else.
 */
export function signedPathOf(
  { credentials }: CarrierAccountView,
  endpoint: string,
  params: Readonly<Record<string, string>> = {},
): string {
  const keyName = SHORT_KEY.has(endpoint) ? 'key' : 'apiKey';
  const query = new URLSearchParams({ ...params, [keyName]: credentials['apiKey'] ?? '' });
  return `${endpoint}/?${query.toString()}`;
}
