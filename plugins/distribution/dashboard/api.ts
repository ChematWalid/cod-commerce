import { getApiBaseUrl } from '@/vdb/utils/config-utils.js';
import { readRequestToken } from '@cod/plugin-merchant-shell/shell-api';
import { DistributionApiError } from './model/errors';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

async function refusalOf(response: Response): Promise<DistributionApiError> {
  // A proxy can answer an error page instead of JSON: the status alone still tells the UI what to say.
  const body: unknown = await response.json().catch(() => null);
  const code = typeof body === 'object' && body !== null ? (body as Record<string, unknown>)['code'] : undefined;
  return new DistributionApiError(response.status, typeof code === 'string' ? code : undefined);
}

/**
 * Calls the distribution REST API with the session cookie and the active store's channel token, which decides the
 * store whose grant the guard checks. @throws {@link DistributionApiError} on a non-2xx answer.
 */
export async function distributionRequest<T>(path: string, method: Method = 'GET', body?: unknown): Promise<T> {
  const token = readRequestToken();
  const headers: Record<string, string> = { accept: 'application/json' };
  if (token !== null) headers['vendure-token'] = token;
  // Every write says JSON, even one without a body: the api refuses any other write (CSRF, D4981).
  if (method !== 'GET') headers['content-type'] = 'application/json';
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method,
    credentials: 'include',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await refusalOf(response);
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}
