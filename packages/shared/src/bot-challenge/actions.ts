/**
 * The Turnstile `action` each widget declares and the verifier expects back. They are protocol identifiers between
 * our challenge page and our servers, so a token earned on one flow is refused on another (#150, ADR 0012).
 */
export const TURNSTILE_ACTIONS = {
  signup: 'signup',
  codSubmit: 'cod_submit',
} as const;

/** One of {@link TURNSTILE_ACTIONS}. */
export type TurnstileAction = (typeof TURNSTILE_ACTIONS)[keyof typeof TURNSTILE_ACTIONS];
