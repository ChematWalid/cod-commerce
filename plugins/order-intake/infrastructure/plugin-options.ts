/** How the server configures the order intake: the Valkey address (`REDIS_URL`) and the key prefix (`APP_ENV`). */
export interface OrderIntakePluginOptions {
  readonly redisUrl: string;
  /** Starts every Valkey key, so environments sharing a Valkey never read each other's claims. */
  readonly appEnv: string;
}

/** Injection token of the {@link OrderIntakePluginOptions}. */
export const ORDER_INTAKE_OPTIONS: unique symbol = Symbol('OrderIntakePluginOptions');
