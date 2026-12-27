/**
 * The REST request every plugin page sends (issue 682), free of browser globals other than `fetch` so it can be
 * tested: the shell's `createApiRequest` supplies the session's address and store token.
 */

export interface ApiRequestOptions {
  readonly method?: 'GET' | 'POST' | 'PATCH' | 'PUT';
  readonly params?: Readonly<Record<string, string>>;
  readonly body?: object;
}

export interface ApiTransport {
  readonly baseUrl: string;
  /** The active store's channel token. */
  readonly token: string | null;
  /** The page's own error for a refusal: its status and the stable `code` of its body. */
  readonly toError: (status: number, code: string | undefined) => Error;
  /** How long a write may stay unanswered; without it a write waits as long as the browser does. */
  readonly writeTimeoutMs?: number | undefined;
}

async function codeOf(response: Response): Promise<string | undefined> {
  // A proxy can answer an error page instead of JSON: the status alone still tells the UI what to say.
  const body: unknown = await response.json().catch(() => null);
  const code = typeof body === 'object' && body !== null && 'code' in body ? body.code : undefined;
  return typeof code === 'string' ? code : undefined;
}

function headersOf(token: string | null, method: string): Record<string, string> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (token !== null) headers['vendure-token'] = token;
  // Every write says JSON, even one without a body: the api refuses any other write (CSRF, D4981).
  if (method !== 'GET') headers['content-type'] = 'application/json';
  return headers;
}

/**
 * Calls the REST API with the session cookie and the store's channel token.
 *
 * @throws the transport's error on a non-2xx answer; `TypeError` when the server cannot be reached; a `TimeoutError`
 * when a write got no answer, which the server may still have carried out.
 */
export async function sendApiRequest<T>(
  { baseUrl, token, toError, writeTimeoutMs }: ApiTransport,
  path: string,
  { method = 'GET', params = {}, body }: ApiRequestOptions = {},
): Promise<T> {
  const query = new URLSearchParams(params).toString();
  const isTimed = method !== 'GET' && writeTimeoutMs !== undefined;
  const response = await fetch(`${baseUrl}${path}${query === '' ? '' : `?${query}`}`, {
    method,
    credentials: 'include',
    headers: headersOf(token, method),
    body: body === undefined ? null : JSON.stringify(body),
    signal: isTimed ? AbortSignal.timeout(writeTimeoutMs) : null,
  });
  if (!response.ok) throw toError(response.status, await codeOf(response));
  return (await response.json()) as T;
}
