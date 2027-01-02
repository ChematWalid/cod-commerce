import { IDEMPOTENCY_KEY_HEADER } from '@cod/shared';

const WRITE_TIMEOUT_MS = 30_000;
const NO_CONTENT = 204;

export interface ApiRequestOptions {
  readonly method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  readonly params?: Readonly<Record<string, string>>;
  readonly body?: object;
  readonly idempotencyKey?: string;
}

export interface ApiTransport {
  readonly baseUrl: string;
  readonly token: string | null;
  readonly toError: (status: number, code: string | undefined, body: unknown) => Error;
}

function codeOf(body: unknown): string | undefined {
  const code = typeof body === 'object' && body !== null && 'code' in body ? body.code : undefined;
  return typeof code === 'string' ? code : undefined;
}

function headersOf(token: string | null, method: string, idempotencyKey: string | undefined): Headers {
  const headers = new Headers({ accept: 'application/json' });
  if (token !== null) headers.set('vendure-token', token);
  if (method !== 'GET') headers.set('content-type', 'application/json');
  if (idempotencyKey !== undefined) headers.set(IDEMPOTENCY_KEY_HEADER, idempotencyKey);
  return headers;
}

export async function sendApiRequest<T>(
  { baseUrl, token, toError }: ApiTransport,
  path: string,
  { method = 'GET', params = {}, body, idempotencyKey }: ApiRequestOptions = {},
): Promise<T> {
  const query = new URLSearchParams(params).toString();
  const response = await fetch(`${baseUrl}${path}${query === '' ? '' : `?${query}`}`, {
    method,
    credentials: 'include',
    headers: headersOf(token, method, idempotencyKey),
    body: body === undefined ? null : JSON.stringify(body),
    signal: method === 'GET' ? null : AbortSignal.timeout(WRITE_TIMEOUT_MS),
  });
  if (!response.ok) {
    const refusal: unknown = await response.json().catch(() => null);
    throw toError(response.status, codeOf(refusal), refusal);
  }
  return (response.status === NO_CONTENT ? undefined : await response.json()) as T;
}
