import { CarrierNoAnswerError } from '@cod/shared';

/**
 * What `ask` answers within `timeoutMs`. The signal tells the adapter to stop; one that ignores it is given up on.
 *
 * @throws {CarrierNoAnswerError} when the time is up.
 */
export function answerWithin<T>(timeoutMs: number, ask: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const signal = AbortSignal.timeout(timeoutMs);
  const timeUp = new Promise<never>((_resolve, reject) => {
    signal.addEventListener('abort', () => {
      reject(new CarrierNoAnswerError());
    });
  });
  return Promise.race([ask(signal), timeUp]);
}
