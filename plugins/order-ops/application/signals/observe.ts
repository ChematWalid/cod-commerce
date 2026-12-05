import type { CallEnded, OrderFlowSignals } from '../../domain/ports/order-signals.port';
import { ORDER_OPS_SPANS, OUTCOME_OK } from '../../domain/signals/constants';
import { type EditKind, outcomeOf } from '../../domain/signals/classify';

const MS_PER_SECOND = 1000;

/** Seconds since `started`, a `performance.now()` reading. */
export const secondsSince = (started: number): number => (performance.now() - started) / MS_PER_SECOND;

/** What an edit learns on its way, for the one signal it ends with. */
export interface EditSeen {
  kinds: readonly EditKind[];
  drift: number | null;
  upsellSwitch: boolean;
}

/** Runs `work` and reports how it ended with `end`, then answers or rethrows what it did; `okOutcome` names a success. */
export async function observeCall<T>(
  work: () => Promise<T>,
  end: (ended: CallEnded, seconds: number) => void,
  okOutcome: () => string = () => OUTCOME_OK,
): Promise<T> {
  const started = performance.now();
  try {
    const result = await work();
    end({ outcome: okOutcome() }, secondsSince(started));
    return result;
  } catch (error: unknown) {
    end({ outcome: outcomeOf(error), error }, secondsSince(started));
    throw error;
  }
}

/** Runs an edit in its span; `work` fills `seen` as it learns what the edit does. */
export function observeEdit<T>(signals: OrderFlowSignals, work: (seen: EditSeen) => Promise<T>): Promise<T> {
  const seen: EditSeen = { kinds: [], drift: null, upsellSwitch: false };
  return observeCall(
    () => signals.traced(ORDER_OPS_SPANS.edit, () => work(seen)),
    ({ outcome, error }, seconds) => {
      signals.editEnded({ ...seen, outcome, seconds, error });
    },
  );
}
