import { isLocalAppEnv } from './delivery-env';

/**
 * The storefront's Turnstile settings (D3415, D3446): the challenge page the checkout frames, and the public site key
 * that page renders the widget with. Both unset is valid: the form then sends no token and intake records
 * `TURNSTILE_MISSING` (D3413). Issues name variables and rules, never values.
 */

/** Where the checkout frames the challenge page, and the key the page renders the widget with. */
export interface TurnstileChallenge {
  /** The challenge page's origin (`challenge.<platformDomain>`); messages from any other origin are ignored. */
  readonly origin: string;
  /** The public site key; it is not a secret, Cloudflare shows it to every visitor. */
  readonly siteKey: string;
  /** Whether a store page may be an `http:` parent: in development and test only, where stores are `*.localhost`. */
  readonly httpParents: boolean;
}

const valueOf = (env: NodeJS.Dict<string>, key: string): string => env[key]?.trim() ?? '';

/** The issue of `TURNSTILE_CHALLENGE_URL`, or undefined when it is unset or usable here. */
function challengeUrlIssue(env: NodeJS.Dict<string>): string | undefined {
  const value = valueOf(env, 'TURNSTILE_CHALLENGE_URL');
  if (value === '') return undefined;
  const protocol = URL.canParse(value) ? new URL(value).protocol : '';
  if (protocol === 'https:') return undefined;
  if (protocol === 'http:' && isLocalAppEnv(env)) return undefined;
  return isLocalAppEnv(env)
    ? 'TURNSTILE_CHALLENGE_URL must be an http:// or https:// URL'
    : 'TURNSTILE_CHALLENGE_URL must be an https:// URL unless APP_ENV is development or test';
}

/** Every issue of the Turnstile settings, for the boot check. */
export function turnstileEnvIssues(env: NodeJS.Dict<string>): string[] {
  const urlIssue = challengeUrlIssue(env);
  if (urlIssue !== undefined) return [urlIssue];
  const framed = valueOf(env, 'TURNSTILE_CHALLENGE_URL') !== '';
  if (framed && valueOf(env, 'TURNSTILE_SITE_KEY') === '') {
    return ['TURNSTILE_SITE_KEY is required when TURNSTILE_CHALLENGE_URL is set'];
  }
  return [];
}

/**
 * The challenge of `env`, or `null` when none is configured (or the boot check would refuse it), so the form sends
 * orders without a token.
 */
export function readTurnstileChallenge(env: NodeJS.Dict<string>): TurnstileChallenge | null {
  const url = valueOf(env, 'TURNSTILE_CHALLENGE_URL');
  const siteKey = valueOf(env, 'TURNSTILE_SITE_KEY');
  if (url === '' || siteKey === '' || turnstileEnvIssues(env).length > 0) return null;
  return { origin: new URL(url).origin, siteKey, httpParents: isLocalAppEnv(env) };
}
