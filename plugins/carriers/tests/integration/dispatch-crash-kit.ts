import { vi } from 'vitest';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { CarrierCalls } from '../../application/carrier-calls';
import { CarrierHandover } from '../../application/carrier-handover';
import { ParcelSettlement } from '../../application/parcel-settlement';
import { ParcelSteps } from '../../application/parcel-steps';
import { CarrierAccounts } from '../../index';
import { NO_HTTP } from '../fixtures/no-http';
import { type dispatchKit, fakes } from './dispatch-kit';

export const CRASH_POINTS = [
  'after the lease',
  'after callStartedAt',
  "after the carrier's yes",
  'after the tracking number is saved',
] as const;
export type CrashPoint = (typeof CRASH_POINTS)[number];

const neverComesBack = (): Promise<never> => new Promise(() => undefined);

export function crashKit(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
  const dieDuringCreate = (reached: () => void, carrierMadeParcel: boolean) =>
    vi.spyOn(suite.app.get(CarrierCalls), 'call').mockImplementationOnce(async (scope, accountId, work) => {
      const view = await suite.app.get(CarrierAccounts).forCall(scope, accountId);
      const adapter = Object.values(fakes).find(({ system }) => system === view?.system);
      if (view === null || adapter === undefined) throw new Error('the account has no fake');
      adapter.script.push((_input, make) => {
        if (carrierMadeParcel) make();
        reached();
        return neverComesBack();
      });
      const { signal } = new AbortController();
      return work(adapter, view, { signal, http: NO_HTTP(signal) }) as never;
    });

  const crashes: Readonly<Record<CrashPoint, (reached: () => void) => unknown>> = {
    'after the lease': (reached) =>
      vi.spyOn(suite.app.get(CarrierHandover), 'run').mockImplementationOnce(() => (reached(), neverComesBack())),
    'after callStartedAt': (reached) => dieDuringCreate(reached, false),
    "after the carrier's yes": (reached) => dieDuringCreate(reached, true),
    'after the tracking number is saved': (reached) =>
      vi.spyOn(suite.app.get(ParcelSettlement), 'ship').mockImplementationOnce(() => (reached(), neverComesBack())),
  };

  const crashAt = async (point: CrashPoint, parcelId: string): Promise<void> => {
    await new Promise<void>((resolve, reject) => {
      crashes[point](resolve);
      kit.run(parcelId).then(() => {
        reject(new Error('the attempt lived'));
      }, reject);
    });
  };

  const breakShipping = (): (() => void) => {
    const broken = vi.spyOn(suite.app.get(ParcelSteps), 'sendOff').mockRejectedValue(new TypeError('synthetic fault'));
    return () => {
      broken.mockRestore();
    };
  };

  return { crashAt, breakShipping };
}
