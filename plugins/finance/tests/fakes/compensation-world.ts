import { LostParcelService } from '../../application/dues/lost-parcel.service';
import { RecordCompensationEntryService } from '../../application/dues/record-compensation-entry.service';
import { compensationStandingOf } from '../../domain/dues/compensation';
import { desk } from './collection-desk';
import type { CaseMoney, CompensationWorld } from './compensation-cases';
import { dueWorld } from './due-world';
import { CALLER, newRequest } from './wallet-world';

const { scope } = CALLER;
export const LOST_AT = new Date('2026-12-10T10:00:00Z');
export const NOT_LOST_AT = new Date('2026-12-14T10:00:00Z');
export const PAID_AT = new Date('2026-12-12T10:00:00Z');

export function compensationWorld() {
  const money = desk();
  const { carrierAccountId, walletId } = money;
  const world = dueWorld(money);
  const parcels = new LostParcelService(world.ports);
  const service = new RecordCompensationEntryService(world.ports);
  const lostParcel = (endId: string) => ({
    ...{ endId, parcelId: '71', codOrderId: '10', storeId: '5', carrierAccountId, lostAt: LOST_AT },
  });
  const firstId = (): string => world.compensations[0]?.id ?? '';
  const standing = () => compensationStandingOf(world.entriesOf(firstId()));
  const [note, occurredAt] = ['agreed on the phone', PAID_AT];

  const entered = (entry: CaseMoney) => {
    const { kind, amount } = entry;
    const [id, request] = [firstId(), newRequest()];
    const allowed = { seen: standing().amount, requirePermissionTo: () => undefined };
    if (kind === 'amount') return service.changeExpected(CALLER, id, { amount, note, ...allowed }, request);
    if (kind === 'payment') {
      return service.receive(CALLER, id, { amount, walletId, method: 'cash', occurredAt }, request);
    }
    if (kind === 'kept') return service.keep(CALLER, id, { amount, note }, request);
    if (kind === 'given-back') {
      const given = { amount, walletId: entry.isFromWallet ? walletId : null, occurredAt };
      return service.giveBack(CALLER, id, given, request);
    }
    const correctsId = world.entriesOf(id).findLast((one) => one.kind === entry.of)?.id ?? '';
    return service.correct(CALLER, id, { correctsId, amount, note }, request);
  };

  let collectionId = '';

  const cases: CompensationWorld = {
    heardLost: (endId) => parcels.open(scope, lostParcel(endId)),
    heardNotLost: (endId) => parcels.reverse(scope, lostParcel(endId), NOT_LOST_AT),
    entered,
    otherDelivered: (cash) => money.deliver(cash),
    collected: async () => {
      ({ id: collectionId } = await money.record());
      const collection = money.collected(collectionId);
      if (collection === undefined) throw new Error('nothing was collected');
      return collection;
    },
    lastCollectionUndone: () => money.undo(collectionId),
    standings: () => Promise.resolve(world.compensations.map(({ id }) => compensationStandingOf(world.entriesOf(id)))),
    money: () => {
      const { open, wallet } = money.state();
      const held = money.heldOf(carrierAccountId).reduce((sum, { amount }) => sum + amount, 0);
      return Promise.resolve({ held, open, wallet });
    },
    charges: () =>
      Promise.resolve(
        money.entries.filter(({ dueEntryId }) => dueEntryId !== undefined).map(({ kind, amount }) => [kind, amount]),
      ),
  };
  return { ...world, money, carrierAccountId, walletId, parcels, service, lostParcel, firstId, standing, cases };
}
