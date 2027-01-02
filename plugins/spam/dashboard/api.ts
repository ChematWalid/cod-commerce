import { getApiBaseUrl } from '@/vdb/utils/config-utils.js';
import { readRequestToken } from '@cod/plugin-merchant-shell/shell-api';
import { SpamApiError } from './model/errors';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const textOf = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

async function refusalOf(response: Response): Promise<SpamApiError> {
  // A proxy can answer an error page instead of JSON: the status alone still tells the UI what to say.
  const body: unknown = await response.json().catch(() => null);
  const record = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  return new SpamApiError(response.status, textOf(record['code']), textOf(record['reason']), record['issues']);
}

/** The query string of the defined values, `?a=1&b=2`, or empty. */
export function queryOf(values: Readonly<Record<string, string | undefined>>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) if (value !== undefined) params.set(name, value);
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/**
 * Calls the spam REST API with the session cookie and the active store's channel token, which decides the store
 * whose grant the guard checks. @throws {@link SpamApiError} on a non-2xx answer.
 */
export async function spamRequest<T>(path: string, method: Method = 'GET', body?: unknown): Promise<T> {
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
