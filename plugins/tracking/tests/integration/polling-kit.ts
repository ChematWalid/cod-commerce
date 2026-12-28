import type { CarrierTrackingStatus, ParcelRef, ParcelStatusEvent } from '@cod/shared';
import type { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { PollAccountService } from '../../application/poll-account.service';

export const nowAt =
  (status: CarrierTrackingStatus | null, rawStatus: string, over: Partial<ParcelStatusEvent> = {}) =>
  (parcels: readonly ParcelRef[]): Promise<ParcelStatusEvent[]> =>
    Promise.resolve(
      parcels.map(({ trackingNumber }) => ({
        ...{ trackingNumber, status, rawStatus, eventKey: '', isCurrent: true as const },
        occurredAt: new Date().toISOString(),
        ...over,
      })),
    );

export function pollingKit(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
  const accountOf = async (parcelId: string) => String((await kit.rowOf(parcelId))['carrierAccountId']);
  const poll = async (accountId: string, business = suite.fixtures.a) => {
    const scope = await kit.api().scopeOf(business);
    const account = { accountId, businessId: scope.businessId, system: 'test-finds' };
    await suite.app.get<PollAccountService<never>>(PollAccountService).run(scope, account);
  };
  const makeDue = (parcelId: string) =>
    kit.api().sql('UPDATE parcel SET "nextCheckAt" = NULL WHERE id = $1', [parcelId]);
  return { accountOf, poll, makeDue };
}
