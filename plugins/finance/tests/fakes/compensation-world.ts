import { LostParcelService } from '../../application/dues/lost-parcel.service';
import { compensationStandingOf } from '../../domain/dues/compensation';
import type { CompensationWorld } from './compensation-cases';
import { dueWorld } from './due-world';
import { CALLER } from './wallet-world';

const { scope } = CALLER;
export const LOST_AT = new Date('2026-12-10T10:00:00Z');
export const NOT_LOST_AT = new Date('2026-12-14T10:00:00Z');

export function compensationWorld() {
  const world = dueWorld();
  const parcels = new LostParcelService(world.ports);
  const lostParcel = (endId: string) => ({
    ...{ endId, parcelId: '71', codOrderId: '10', storeId: '5', carrierAccountId: '8', lostAt: LOST_AT },
  });

  const cases: CompensationWorld = {
    heardLost: (endId) => parcels.open(scope, lostParcel(endId)),
    heardNotLost: (endId) => parcels.reverse(scope, lostParcel(endId), NOT_LOST_AT),
    standings: () => Promise.resolve(world.compensations.map(({ id }) => compensationStandingOf(world.entriesOf(id)))),
  };
  return { ...world, parcels, lostParcel, cases };
}
