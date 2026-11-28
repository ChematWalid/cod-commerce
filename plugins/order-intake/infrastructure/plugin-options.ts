/** How the server configures the order intake: the Valkey address (`REDIS_URL`) and the key prefix (`APP_ENV`). */
export interface OrderIntakePluginOptions {
  readonly redisUrl: string;
  /** Starts every Valkey key, so environments sharing a Valkey never read each other's claims. */
  readonly appEnv: string;
  /**
   * Test environments only: screen with the accept-all stand-in instead of failing every submit closed, until the
   * intake buckets and Turnstile are wired (P3.S4 Task 9, D3440). Never set by the server config.
   */
  readonly acceptAllScreening?: boolean;
}

/** Injection token of the {@link OrderIntakePluginOptions}. */
export const ORDER_INTAKE_OPTIONS: unique symbol = Symbol('OrderIntakePluginOptions');
