import type { TenantScope } from '@cod/shared';
import { CollectionNotFoundError } from '../../domain/errors';
import type { Collection } from '../../domain/collections/collection';
import type { EndedDelivery, StandingCoverage } from '../../domain/ports/collections.port';
import type { CollectionPorts } from './collection-ports';

export interface VoidDelivery extends EndedDelivery {
  readonly parcelId: string;
}

export class ReleaseDeliveryService {
  constructor(private readonly ports: Pick<CollectionPorts, 'cash' | 'lock' | 'collections' | 'charges'>) {}

  async release(tx: TenantScope, delivery: VoidDelivery): Promise<boolean> {
    const { collections, cash } = this.ports;
    const read = await collections.standingCoverageOf(tx, delivery);
    if (read === null) return false;
    const collection = await this.locked(tx, delivery, read);
    const coverage = await collections.standingCoverageOf(tx, delivery);
    if (coverage === null) return false;
    await collections.release(tx, coverage.id, new Date());
    await cash.mark(tx, [delivery.codOrderId], null);
    if (!coverage.isUnpaid) await this.oweBack(tx, collection, coverage, delivery);
    return true;
  }

  private async locked(
    tx: TenantScope,
    { codOrderId }: VoidDelivery,
    { collectionId }: StandingCoverage,
  ): Promise<Collection> {
    const { collections, cash, lock } = this.ports;
    const found = await collections.find(tx, collectionId);
    if (found === null) throw new CollectionNotFoundError();
    await cash.lockOrders(tx, [codOrderId]);
    await lock.hold(tx, found.carrierAccountId);
    const locked = await collections.lock(tx, collectionId);
    if (locked === null) throw new CollectionNotFoundError();
    return locked;
  }

  private async oweBack(
    tx: TenantScope,
    { carrierAccountId, createdAt }: Collection,
    { id: coverageId, storeId, amount }: StandingCoverage,
    { codOrderId, parcelId }: VoidDelivery,
  ): Promise<void> {
    await this.ports.charges.append(tx, {
      ...{ carrierAccountId, kind: 'payout-owed-back', amount, occurredAt: createdAt },
      ...{ storeId, codOrderId, parcelId, coverageId },
    });
  }
}
