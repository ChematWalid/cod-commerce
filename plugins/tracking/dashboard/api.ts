import { getApiBaseUrl } from '@/vdb/utils/config-utils.js';
import { readRequestToken } from '@cod/plugin-merchant-shell/shell-api';
import { TrackingApiError } from './model/errors';

interface RequestOptions {
  readonly method?: 'GET' | 'POST' | 'PATCH' | 'PUT';
  readonly params?: Readonly<Record<string, string>>;
  readonly body?: object;
}

async function refusalOf(response: Response): Promise<TrackingApiError> {
  // A proxy can answer an error page instead of JSON: the status alone still tells the UI what to say.
  const body: unknown = await response.json().catch(() => null);
  const code = typeof body === 'object' && body !== null && 'code' in body ? body.code : undefined;
  return new TrackingApiError(response.status, typeof code === 'string' ? code : undefined);
}

/**
 * Calls the REST API with the session cookie and the active store's channel token.
 *
 * @throws {TrackingApiError} on a non-2xx answer.
 */
export async function trackingRequest<T>(
  path: string,
  { method = 'GET', params = {}, body }: RequestOptions = {},
): Promise<T> {
  const token = readRequestToken();
  const headers: Record<string, string> = { accept: 'application/json' };
  if (token !== null) headers['vendure-token'] = token;
  // Every write says JSON, even one without a body: the api refuses any other write (CSRF, D4981).
  if (method !== 'GET') headers['content-type'] = 'application/json';
  const query = new URLSearchParams(params).toString();
  const response = await fetch(`${getApiBaseUrl()}${path}${query === '' ? '' : `?${query}`}`, {
    method,
    credentials: 'include',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await refusalOf(response);
  return (await response.json()) as T;
}
