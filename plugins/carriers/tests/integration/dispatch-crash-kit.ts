import { vi } from 'vitest';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { CarrierCalls } from '../../application/carrier-calls';
import { CarrierHandover } from '../../application/carrier-handover';
import { ParcelSettlement } from '../../application/parcel-settlement';
import { CarrierAccounts } from '../../index';
import { NO_HTTP } from '../fixtures/no-http';
import { type dispatchKit, fakes } from './dispatch-kit';

/** Where the worker dies: each is right after one commit (or, for the carrier's yes, right before the next). */
export const CRASH_POINTS = [
  'after the lease',
  'after callStartedAt',
  "after the carrier's yes",
  'after the tracking number is saved',
] as const;
export type CrashPoint = (typeof CRASH_POINTS)[number];

/** A step of a process that died: it never comes back, so nothing after it runs, no `catch` and no `finally`. */
const died = (): Promise<never> => new Promise(() => undefined);

export function crashKit(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
  /** Runs the work up to the create, which reaches the carrier's books or not, and never comes back. */
  const dieInTheCall = (reached: () => void, made: boolean) =>
    vi.spyOn(suite.app.get(CarrierCalls), 'call').mockImplementationOnce(async (scope, accountId, work) => {
      const view = await suite.app.get(CarrierAccounts).forCall(scope, accountId);
      const adapter = Object.values(fakes).find(({ system }) => system === view?.system);
      if (view === null || adapter === undefined) throw new Error('the account has no fake');
      adapter.script.push((_input, make) => {
        if (made) make();
        reached();
        return died();
      });
      const { signal } = new AbortController();
      return work(adapter, view, { signal, http: NO_HTTP(signal) }) as never;
    });

  const crashes: Readonly<Record<CrashPoint, (reached: () => void) => unknown>> = {
    'after the lease': (reached) =>
      vi.spyOn(suite.app.get(CarrierHandover), 'run').mockImplementationOnce(() => (reached(), died())),
    'after callStartedAt': (reached) => dieInTheCall(reached, false),
    "after the carrier's yes": (reached) => dieInTheCall(reached, true),
    'after the tracking number is saved': (reached) =>
      vi.spyOn(suite.app.get(ParcelSettlement), 'ship').mockImplementationOnce(() => (reached(), died())),
  };

  /** One attempt that dies at `point`. */
  const crashAt = async (point: CrashPoint, parcelId: string): Promise<void> => {
    await new Promise<void>((resolve, reject) => {
      crashes[point](resolve);
      kit.run(parcelId).then(() => {
        reject(new Error('the attempt lived'));
      }, reject);
    });
  };

  return { crashAt };
}
