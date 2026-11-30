import { isPlatformLanguageCode } from '@cod/shared';

/**
 * The `postMessage` protocol between the challenge page (`challenge.<platformDomain>`) and the checkout frame on a
 * store page (D3415). The page posts `{ type: token, token }` to the store's exact origin, `token: ''` when the widget's
 * token expired, and `{ type: shown, shown }` when the widget appears or goes; the checkout posts `{ type: reset }` to
 * the challenge origin after spending a token (D3441 (6)).
 */
export const TURNSTILE_MESSAGE_TYPES = {
  token: 'cod-turnstile',
  shown: 'cod-turnstile-shown',
  reset: 'cod-turnstile-reset',
} as const;

/** The query parameter that names the store origin the challenge page posts its token to. */
export const CHALLENGE_PARENT_PARAM = 'parent';

/** The query parameter that names the store page's language, which the widget speaks when it has to show. */
export const CHALLENGE_LANGUAGE_PARAM = 'lang';

/** The widget language for the `lang` query value: a platform language, else Turnstile's own choice (`auto`). */
export function widgetLanguageOf(raw: unknown): string {
  return typeof raw === 'string' && isPlatformLanguageCode(raw) ? raw : 'auto';
}

/** The label of the challenge host under the platform domain; `challenge` is a reserved store subdomain. */
export const CHALLENGE_SUBDOMAIN = 'challenge';

/** The storefront route the proxy rewrites the challenge host to; on a store host it answers 404. */
export const CHALLENGE_ROUTE_PATH = '/challenge';

/** Whether `value` is a plain object, the only shape a protocol message has. */
export function isMessageRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
