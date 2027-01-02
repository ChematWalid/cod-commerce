import type { ParcelEnd } from '@cod/shared';
import { CorrectChargeService } from '../../application/charges/correct-charge.service';
import { PayChargesService } from '../../application/charges/pay-charges.service';
import { PostReturnFeeService } from '../../application/charges/post-return-fee.service';
import { ReverseReturnFeeService } from '../../application/charges/reverse-return-fee.service';
import { ReleaseDeliveryService } from '../../application/collections/release-delivery.service';
import { VoidEndService } from '../../application/collections/void-end.service';
import { desk } from './collection-desk';
import type { EndedParcelWorld } from './ended-parcel-cases';
import { CALLER, newRequest } from './wallet-world';

const { scope } = CALLER;
export const ENDED_AT = new Date('2026-12-10T10:00:00Z');
export const RETURNED_AT = new Date('2026-12-09T10:00:00Z');
const OPENING_DAY = new Date('2026-12-15T23:00:00Z');
const RETURN_FEE = 350;

export function endedParcelWorld() {
  const world = desk();
  const { ports, carrierAccountId, walletId, entries, collected: found } = world;
  world.carriers.set(carrierAccountId, { isDeleted: false, home: RETURN_FEE, desk: RETURN_FEE });
  const orderId = world.deliver(0);
  const parcel = { parcelId: '71', codOrderId: orderId };
  const collections: string[] = [];

  const ended = (endId: string, amount: number) => {
    world.change(orderId, { endId, amount, endedAt: ENDED_AT });
  };
  const correctionOf = (endId: string, end: ParcelEnd) =>
    new VoidEndService(
      ports.cash,
      new ReverseReturnFeeService(ports),
      new ReleaseDeliveryService(ports),
      ports.signals,
    ).apply(scope, { ...parcel, endId, end, carrierAccountId });
  const correct = (kind: string, billed: number, change: object = {}) => {
    const entryId = entries.findLast((entry) => entry.kind === kind)?.id ?? '';
    const asked = { carrierAccountId, entryId, billed, note: 'agreed', ...change };
    return new CorrectChargeService(ports).correct(CALLER, asked, newRequest());
  };

  const cases: EndedParcelWorld = {
    orderId,
    delivered: ended,
    cameBack: ended,
    endTakenBack: () => {
      world.change(orderId, { endId: null, amount: 0 });
    },
    otherDelivered: world.deliver,
    heardReturn: (endId) =>
      new PostReturnFeeService(ports).post(scope, {
        ...{ ...parcel, endId, storeId: '5', carrierAccountId, deliveryType: 'home', returnedAt: RETURNED_AT },
      }),
    heardCorrection: correctionOf,
    collected: async (isIntoWallet, payout) => {
      collections.push((await world.record({ walletId: isIntoWallet ? walletId : null, ...payout })).id);
    },
    openingBalance: async () => {
      collections.push((await world.open(OPENING_DAY)).id);
    },
    undone: (index) => world.undo(collections[index] ?? ''),
    chargesPaid: (amount) =>
      new PayChargesService(ports).pay(CALLER, { carrierAccountId, walletId, amount }, newRequest()),
    corrected: (kind, amount) => correct(kind, amount),
    shown: () => {
      const { open, wallet } = world.state();
      const held = world.heldOf(carrierAccountId).reduce((sum, { amount }) => sum + amount, 0);
      const payoutState = world.orders.get(orderId)?.payoutState ?? null;
      return Promise.resolve({ held, open, wallet, payoutState });
    },
    coverage: () =>
      Promise.resolve(
        collections
          .flatMap(world.coverageOf)
          .filter(({ codOrderId }) => codOrderId === orderId)
          .map(({ id, isUnpaid }) => ({ isUnpaid, isReleased: world.released.has(id) })),
      ),
    charges: () => Promise.resolve(entries.map(({ kind, amount }) => [kind, amount] as const)),
  };
  const collectionOf = (index: number) => found(collections[index] ?? '');
  return { ...world, orderId, cases, correct, correctionOf, collectionOf };
}
