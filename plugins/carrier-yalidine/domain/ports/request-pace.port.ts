/** The platform's token bucket, as far as pacing requests needs it. */
export interface RequestPace {
  consumeRule(
    rule: { readonly capacity: number; readonly windowSeconds: number; readonly outage: 'open' },
    key: string,
  ): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }>;
}
