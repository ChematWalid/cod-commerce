import { getApiBaseUrl } from '@/vdb/utils/config-utils.js';
import { readRequestToken } from '@cod/plugin-merchant-shell/shell-api';
import { CUSTOMERS_EXPORT_TRUNCATED_HEADER } from '@cod/shared';
import { CustomersApiError } from './model/errors';

type Method = 'GET' | 'POST' | 'PATCH';

/** The query string of the defined values, `?a=1&b=2`, or empty. */
export function queryOf(values: Readonly<Record<string, string | undefined>>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) if (value !== undefined) params.set(name, value);
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

async function send(path: string, method: Method, body?: unknown): Promise<Response> {
  const token = readRequestToken();
  const headers: Record<string, string> = { accept: 'application/json' };
  if (token !== null) headers['vendure-token'] = token;
  // Every write says JSON, a bodiless one too: the API refuses any other type (CSRF).
  if (method !== 'GET') headers['content-type'] = 'application/json';
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method,
    credentials: 'include',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.ok) return response;
  // A proxy can answer an error page instead of JSON: the status alone still tells the UI what to say.
  const refusal: unknown = await response.json().catch(() => null);
  const code = typeof refusal === 'object' && refusal !== null ? (refusal as Record<string, unknown>)['code'] : null;
  throw new CustomersApiError(response.status, typeof code === 'string' ? code : undefined);
}

/**
 * Calls the customers REST API with the session cookie and the active store's channel token.
 * @throws {@link CustomersApiError} on a non-2xx answer.
 */
export async function customersRequest<T>(path: string, method: Method = 'GET', body?: unknown): Promise<T> {
  return (await (await send(path, method, body)).json()) as T;
}

/** The export file of the filtered list, and whether the server's cap cut it; the filters travel in the body, never the URL. */
export async function customersExport(
  params: Readonly<Record<string, string | undefined>>,
): Promise<{ readonly blob: Blob; readonly truncated: boolean }> {
  const response = await send('/customers/export', 'POST', params);
  return { blob: await response.blob(), truncated: response.headers.get(CUSTOMERS_EXPORT_TRUNCATED_HEADER) === 'true' };
}
