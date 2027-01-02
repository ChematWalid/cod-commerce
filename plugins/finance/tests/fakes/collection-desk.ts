import { OpeningBalanceService } from '../../application/collections/opening-balance.service';
import { type PayoutDraft, PreviewCollectionService } from '../../application/collections/preview-collection.service';
import {
  type Payout,
  type PayoutRecorder,
  RecordCollectionService,
} from '../../application/collections/record-collection.service';
import { UndoCollectionService } from '../../application/collections/undo-collection.service';
import { collectionWorld } from './collection-world';
import { CALLER, newRequest } from './wallet-world';

export const DECEMBER = new Date('2026-11-30T23:00:00Z');

export const OWNER: PayoutRecorder = { ...CALLER, mayWriteOff: true };
export const COLLECTOR: PayoutRecorder = { ...CALLER, actorId: 4, mayWriteOff: false };

export function desk() {
  const world = collectionWorld();
  const { ports, wallets, openOf, keyOf, heldOf, orders, saved } = world;
  const [carrierAccountId, walletId] = [world.addCarrier(), wallets.add()];
  const recordAs = (recorder: PayoutRecorder, change: Partial<Payout> = {}, request = newRequest()) => {
    const payout = { carrierAccountId, walletId, heldKey: keyOf(carrierAccountId), ...change };
    return new RecordCollectionService(ports).record(recorder, payout, request);
  };
  const record = (change: Partial<Payout> = {}, request = newRequest()) =>
    recordAs(OWNER, { note: 'agreed', ...change }, request);
  const preview = (change: Partial<PayoutDraft> = {}, recorder = OWNER) =>
    new PreviewCollectionService(ports).payout(recorder, {
      ...{ carrierAccountId, heldKey: keyOf(carrierAccountId) },
      ...change,
    });
  const open = (endedBefore = DECEMBER, change: object = {}) =>
    new OpeningBalanceService(ports).record(
      CALLER,
      { carrierAccountId, heldKey: keyOf(carrierAccountId), endedBefore, note: 'before we began', ...change },
      newRequest(),
    );
  const previewOpening = (endedBefore = DECEMBER, change: object = {}) =>
    new PreviewCollectionService(ports).opening(CALLER.scope, {
      ...{ carrierAccountId, heldKey: keyOf(carrierAccountId), endedBefore },
      ...change,
    });
  const undo = (collectionId: string, request = newRequest()) =>
    new UndoCollectionService(ports).undo(CALLER, { collectionId, note: 'counted twice' }, request);
  const state = () => ({
    held: heldOf(carrierAccountId).length,
    open: Number(openOf(carrierAccountId)),
    wallet: Number(wallets.balanceOf(walletId)),
  });
  const stateOf = (id: string) => orders.get(id)?.payoutState;
  const collected = (id: string) => saved.get(id);
  const deliver = (amount: number, change = {}) => world.deliver(carrierAccountId, amount, change);
  const owes = (amount: number) => world.owes(carrierAccountId, amount);
  return {
    ...world,
    carrierAccountId,
    walletId,
    recordAs,
    record,
    preview,
    open,
    previewOpening,
    undo,
    state,
    stateOf,
    collected,
    deliver,
    owes,
  };
}
