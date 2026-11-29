/**
 * Cloudflare's Turnstile script, explicit rendering (ADR 0012). It loads on the challenge host only, never on a store
 * page, so store pages make no third-party request.
 */
export const TURNSTILE_SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
