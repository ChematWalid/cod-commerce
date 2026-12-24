import { type CarrierCall, type CarrierHttp, CarrierNoAnswerError } from '@cod/shared';

/** The guarded HTTP client of one call: it stops when `signal` does. */
export type CarrierHttpOf = (signal: AbortSignal) => CarrierHttp;

/** How long one call may last, and what it reaches the carrier through. */
export interface CallSettings {
  readonly timeoutMs: number;
  readonly httpOf: CarrierHttpOf;
}

/**
 * What `ask` answers in time. The call's signal tells the adapter to stop; one that ignores it is given up on.
 *
 * @throws {CarrierNoAnswerError} when the time is up.
 */
export function answerWithin<T>(
  { timeoutMs, httpOf }: CallSettings,
  ask: (call: CarrierCall) => Promise<T>,
): Promise<T> {
  const signal = AbortSignal.timeout(timeoutMs);
  const timeUp = new Promise<never>((_resolve, reject) => {
    signal.addEventListener('abort', () => {
      reject(new CarrierNoAnswerError());
    });
  });
  return Promise.race([ask({ signal, http: httpOf(signal) }), timeUp]);
}
