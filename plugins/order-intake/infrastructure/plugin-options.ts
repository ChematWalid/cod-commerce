/** The Turnstile side of {@link OrderIntakePluginOptions}: the same `TURNSTILE_*` settings sign-up reads (D3412). */
export interface IntakeChallengeOptions {
  /** `TURNSTILE_SECRET_KEY`. */
  readonly secretKey: string;
  /** `TURNSTILE_CHALLENGE_URL`: the page holding the widget; a genuine token reports its host. */
  readonly challengeUrl: string;
  /** `TURNSTILE_SITEVERIFY_URL`: where tokens are checked; the provider's own endpoint when absent. */
  readonly siteverifyUrl?: string | undefined;
}

/** How the server configures the order intake: the Valkey address (`REDIS_URL`) and the key prefix (`APP_ENV`). */
export interface OrderIntakePluginOptions {
  readonly redisUrl: string;
  /** Starts every Valkey key, so environments sharing a Valkey never read each other's claims. */
  readonly appEnv: string;
  /** The intake's Turnstile check; left out while `TURNSTILE_ENABLED` is false, and intakes record it (D3413). */
  readonly challenge?: IntakeChallengeOptions | undefined;
}

/** Injection token of the {@link OrderIntakePluginOptions}. */
export const ORDER_INTAKE_OPTIONS: unique symbol = Symbol('OrderIntakePluginOptions');
