import type { TenantScope } from '@cod/shared';
import type { Collection } from '../../domain/collections/collection';
import { CollectionNotFoundError } from '../../domain/errors';
import type { EndedDelivery, StandingCoverage } from '../../domain/ports/collections.port';
import type { CollectionPorts } from './collection-ports';

export interface VoidDelivery extends EndedDelivery {
  readonly parcelId: string;
}

export class ReleaseDeliveryService {
  constructor(private readonly ports: Pick<CollectionPorts, 'cash' | 'lock' | 'collections' | 'charges'>) {}

  async releaseOfLockedOrder(tx: TenantScope, delivery: VoidDelivery): Promise<boolean> {
    const { collections, cash } = this.ports;
    const coverage = await collections.standingCoverageOf(tx, delivery);
    if (coverage === null) return false;
    const collection = await this.locked(tx, coverage);
    await collections.release(tx, coverage.id, new Date());
    await cash.mark(tx, [delivery.codOrderId], null);
    if (!coverage.isUnpaid) await this.oweBack(tx, collection, coverage, delivery);
    return true;
  }

  private async locked(tx: TenantScope, { collectionId }: StandingCoverage): Promise<Collection> {
    const { collections, lock } = this.ports;
    const found = await collections.find(tx, collectionId);
    if (found === null) throw new CollectionNotFoundError();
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
