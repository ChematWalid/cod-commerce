import { getApiBaseUrl } from '@/vdb/utils/config-utils.js';
import { readRequestToken } from '@cod/plugin-merchant-shell/shell-api';
import { IDEMPOTENCY_KEY_HEADER } from '@cod/shared';

/** A refusal of the orders REST API: its status and, when the body names one, its stable `code`. */
export class OrdersApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    /** The server's own sentence for the refusal (in the caller's language), when it sent one. */
    readonly detail?: string,
    readonly body?: Readonly<Record<string, unknown>>,
  ) {
    super(`The orders API answered ${String(status)}`);
    this.name = 'OrdersApiError';
  }
}

type Params = Readonly<Record<string, string>>;

const textOf = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

async function refusalOf(response: Response): Promise<OrdersApiError> {
  // A proxy can answer an error page instead of JSON: the status alone still tells the UI what to say.
  const body: unknown = await response.json().catch(() => null);
  const record: Record<string, unknown> = typeof body === 'object' && body !== null ? { ...body } : {};
  return new OrdersApiError(response.status, textOf(record['code']), textOf(record['message']), record);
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

/**
 * Sends a change to the order-ops REST API as the store whose channel token is `token`: an order of another store than
 * the active one is acted on with its own store's token (the guard checks the permission on that channel). A
 * placement sends its idempotency key beside the token.
 * @throws {@link OrdersApiError} on a non-2xx answer
 */
export async function ordersSend<T>(
  path: string,
  method: 'POST' | 'PATCH' | 'PUT',
  body: object | undefined,
  as: string | { readonly token: string; readonly idempotencyKey: string },
): Promise<T> {
  const headers = new Headers({ accept: 'application/json' });
  headers.set('vendure-token', typeof as === 'string' ? as : as.token);
  if (typeof as !== 'string') headers.set(IDEMPOTENCY_KEY_HEADER, as.idempotencyKey);
  // Every write says JSON, even one without a body: the api refuses any other write (CSRF, D4981).
  headers.set('content-type', 'application/json');
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method,
    credentials: 'include',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await refusalOf(response);
  return (await response.json()) as T;
}
