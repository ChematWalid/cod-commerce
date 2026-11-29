import { normalizeHost, type NormalizedHost } from '@cod/shared';

/** The store page the challenge page posts its token to, and that store's id (the widget's `cData`, D3412). */
export interface ChallengeParent {
  readonly origin: string;
  readonly storeId: string;
}

/** Whether `http:` parents are allowed: only in development and test, where stores live on `*.localhost`. */
export interface ParentOriginOptions {
  readonly allowHttp: boolean;
}

const HTTPS = 'https:';
const HTTP = 'http:';

/** `param` as an origin when it is exactly one (scheme, host, optional port, nothing else), else `null`. */
function exactOriginOf(param: string, allowHttp: boolean): URL | null {
  if (!URL.canParse(param)) return null;
  const url = new URL(param);
  const allowed = url.protocol === HTTPS || (allowHttp && url.protocol === HTTP);
  return allowed && url.origin === param ? url : null;
}

/**
 * The parent of the challenge page (D3415): `param` must be exactly an `https:` origin (`http:` with `allowHttp`),
 * written as the browser writes `location.origin`, whose host `resolve` maps to an active store. The page then posts
 * the token to that exact origin, never `'*'`, and binds the widget to the store id it returns.
 *
 * @returns the origin and store id, or `null` for anything else (no resolver call for a malformed value)
 */
export async function parentOriginOf(
  param: string | null,
  resolve: (host: NormalizedHost) => Promise<string | null>,
  options: ParentOriginOptions = { allowHttp: false },
): Promise<ChallengeParent | null> {
  if (param === null) return null;
  const url = exactOriginOf(param, options.allowHttp);
  const host = url === null ? null : normalizeHost(url.host);
  if (url === null || host === null) return null;
  const storeId = await resolve(host);
  return storeId === null ? null : { origin: url.origin, storeId };
}
