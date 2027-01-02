export interface EachAttempt<T> {
  work(item: T): Promise<void>;
  failed(item: T, error: unknown): void;
  error(failures: number): Error;
}

/** Does `work` on every item though some fail: each failure is told once, and `error` is thrown when all are done. */
export async function attemptEach<T>(items: Iterable<T> | AsyncIterable<T>, attempt: EachAttempt<T>): Promise<void> {
  let failures = 0;
  for await (const item of items) {
    try {
      await attempt.work(item);
    } catch (cause: unknown) {
      failures += 1;
      attempt.failed(item, cause);
    }
  }
  if (failures > 0) throw attempt.error(failures);
}
