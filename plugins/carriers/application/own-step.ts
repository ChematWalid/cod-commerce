import { OWN_STEP_TIMEOUT_MS } from '../domain/constants';

/**
 * What a caller's work throws when a step of its own failed (its database, its lease) and the carrier was not asked
 * after it. `CarrierCalls.call` throws the `cause`, and neither the breaker nor the metrics count an outage.
 */
export class OwnStepError extends Error {
  override readonly name = 'OwnStepError';

  constructor(override readonly cause: unknown) {
    super('A step of the caller failed');
  }
}

/** Our own step took so long that the call's time would have run out on it. */
class OwnStepTimeoutError extends Error {
  override readonly name = 'OwnStepTimeoutError';
}

/**
 * What a step of the caller's own answers, given up on well before the call's time is up, so that a slow database is
 * never taken for a silent carrier.
 *
 * @throws {OwnStepError} when it fails or takes longer than `timeoutMs`.
 */
export async function ownStep<T>(step: Promise<T>, timeoutMs: number = OWN_STEP_TIMEOUT_MS): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new OwnStepTimeoutError());
    }, timeoutMs);
  });
  try {
    return await Promise.race([step, late]);
  } catch (error: unknown) {
    throw new OwnStepError(error);
  } finally {
    clearTimeout(timer);
  }
}
