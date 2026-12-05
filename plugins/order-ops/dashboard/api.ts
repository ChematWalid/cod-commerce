import { getApiBaseUrl } from '@/vdb/utils/config-utils.js';
import { readRequestToken } from '@cod/plugin-merchant-shell/shell-api';

/** A refusal of the orders REST API: its status and, when the body names one, its stable `code`. */
export class OrdersApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
  ) {
    super(`The orders API answered ${String(status)}`);
    this.name = 'OrdersApiError';
  }
}

type Params = Readonly<Record<string, string>>;

async function refusalOf(response: Response): Promise<OrdersApiError> {
  // A proxy can answer an error page instead of JSON: the status alone still tells the UI what to say.
  const body: unknown = await response.json().catch(() => null);
  const code = typeof body === 'object' && body !== null && 'code' in body ? body.code : undefined;
  return new OrdersApiError(response.status, typeof code === 'string' ? code : undefined);
}

/**
 * Reads `path` of the order-ops REST API (or a public reference route) with the session cookie and the active store's
 * channel token, which decides the store whose grant the guard checks. `signal` aborts a superseded read.
 * @throws {@link OrdersApiError} on a non-2xx answer
 */
export async function ordersRequest<T>(path: string, params: Params = {}, signal?: AbortSignal): Promise<T> {
  const token = readRequestToken();
  const headers: Record<string, string> = { accept: 'application/json' };
  if (token !== null) headers['vendure-token'] = token;
  const query = new URLSearchParams(params).toString();
  const response = await fetch(`${getApiBaseUrl()}${path}${query === '' ? '' : `?${query}`}`, {
    credentials: 'include',
    headers,
    signal,
  });
  if (!response.ok) throw await refusalOf(response);
  return (await response.json()) as T;
}
