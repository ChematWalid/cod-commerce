/** How the server configures spam protection: the Valkey address, the key prefix and the velocity member key. */
export interface SpamPluginOptions {
  readonly redisUrl: string;
  /** Starts every Valkey key, so environments sharing a Valkey never read each other's counts. */
  readonly appEnv: string;
  /** Keys the HMACs velocity stores instead of phones (`COOKIE_SECRET`, under its own label). */
  readonly memberKey: string;
}

/** Injection token of the {@link SpamPluginOptions}. */
export const SPAM_OPTIONS: unique symbol = Symbol('SpamPluginOptions');
