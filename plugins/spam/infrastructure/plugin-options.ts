/** How the server configures spam protection: the Valkey address (`REDIS_URL`) and the key prefix (`APP_ENV`). */
export interface SpamPluginOptions {
  readonly redisUrl: string;
  /** Starts every Valkey key, so environments sharing a Valkey never read each other's counts. */
  readonly appEnv: string;
}

/** Injection token of the {@link SpamPluginOptions}. */
export const SPAM_OPTIONS: unique symbol = Symbol('SpamPluginOptions');
