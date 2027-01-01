import { PLATFORM_CURRENCY_CODE } from '@cod/shared';
import type { Collection } from '../../domain/collections/collection';
import { CollectionAlreadyUndoneError, CollectionNotFoundError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import { once, type Operation, type OperationRequest } from '../once';
import type { CollectionPorts } from './collection-ports';

export interface CollectionUndo {
  readonly collectionId: string;
  readonly note: string;
}

type Undoing = { readonly at: Date; readonly note: string };

export class UndoCollectionService {
  constructor(private readonly ports: CollectionPorts) {}

  undo(caller: FinanceCaller, undo: CollectionUndo, request: OperationRequest): Promise<Operation> {
    const { keys, signals } = this.ports;
    const { scope } = caller;
    return signals.traced(scope, 'undo', () => once(keys, scope, request, () => this.undone(caller, undo)));
  }

  private async undone(caller: FinanceCaller, { collectionId: id, note }: CollectionUndo): Promise<string> {
    const { cash, collections, activity, signals } = this.ports;
    const { scope, actorId } = caller;
    const collection = await this.lockedStanding(caller, id);
    const orderIds = await collections.standingOrderIds(scope, id);
    const undoing = { at: new Date(), note };
    await collections.undo(scope, { id, actorId, ...undoing });
    await cash.mark(scope, orderIds, null);
    await this.counterCharges(caller, collection, undoing);
    await this.takeOutOfWallet(caller, collection, undoing);
    await activity.record(caller, 'collection-undone', id);
    const { carrierAccountId, walletId, receivedAmount, difference } = collection;
    await signals.done(scope, 'undone', {
      ...{ collectionId: id, carrierAccountId, walletId, orderCount: orderIds.length, receivedAmount, difference },
    });
    return id;
  }

  private async lockedStanding({ scope }: FinanceCaller, id: string): Promise<Collection> {
    const { cash, collections, lock } = this.ports;
    const found = await collections.find(scope, id);
    if (found === null) throw new CollectionNotFoundError();
    await cash.lockOrders(scope, await collections.standingOrderIds(scope, id));
    await lock.hold(scope, found.carrierAccountId);
    const locked = await collections.lock(scope, id);
    if (locked === null) throw new CollectionNotFoundError();
    if (locked.undoneAt !== null) throw new CollectionAlreadyUndoneError();
    return locked;
  }

  private async counterCharges(
    { scope, actorId }: FinanceCaller,
    { id: collectionId, carrierAccountId }: Collection,
    { at, note }: Undoing,
  ): Promise<void> {
    const { charges } = this.ports;
    for (const { id, amount, storeId, codOrderId, parcelId } of await charges.ofCollection(scope, collectionId)) {
      await charges.append(scope, {
        ...{ carrierAccountId, kind: 'undo', amount: -amount, occurredAt: at, aboutEntryId: id, collectionId },
        ...{ storeId, codOrderId, parcelId, actorId, note },
      });
    }
  }

  private async takeOutOfWallet(
    { scope, actorId }: FinanceCaller,
    { id: groupId, walletId, receivedAmount, carrierAccountId }: Collection,
    { at, note }: Undoing,
  ): Promise<void> {
    if (walletId === null || receivedAmount === 0) return;
    await this.ports.ledger.postToOpenWallet(scope, {
      ...{ walletId, type: 'undo', amount: -receivedAmount, currency: PLATFORM_CURRENCY_CODE, occurredAt: at },
      ...{ groupId, carrierAccountId, actorId, note },
    });
  }
}
