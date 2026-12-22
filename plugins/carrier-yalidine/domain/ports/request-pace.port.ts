/** The platform's rate limiter, as far as pacing requests needs it. */
export interface RequestPace {
  consumeRule(
    rule: { readonly capacity: number; readonly windowSeconds: number; readonly outage: 'open' },
    key: string,
  ): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }>;
  /** Stops `key` for `seconds`, in every process. */
  hold(key: string, seconds: number): Promise<void>;
  isLocked(key: string): Promise<{ readonly locked: boolean; readonly retryAfterSeconds: number }>;
}
