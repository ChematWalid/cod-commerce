import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import type { Collection, NewCollection } from '../../domain/collections/collection';
import { FinanceTransactionRequiredError } from '../../domain/errors';
import type { PageWindow } from '../../domain/page';
import type {
  CarrierRecap,
  Collections,
  CollectionUndoing,
  EndedDelivery,
  StandingCoverage,
} from '../../domain/ports/collections.port';
import { newestFirst } from '../newest-first';
import { CarrierCollectionDifferenceEntity } from './carrier-collection-difference.entity';
import { CarrierCollectionOrderEntity } from './carrier-collection-order.entity';
import { CarrierCollectionEntity } from './carrier-collection.entity';
import { collectionOf, collectionRowOf, coverageOf } from './collection-rows';

const COVERAGE_ROWS_PER_INSERT = 1_000;
const STANDING = { undoneAt: IsNull(), releasedAt: IsNull() } as const;

interface RecapRow {
  readonly carrierAccountId: string;
  readonly receivedSince: string;
  readonly latestId: string | null;
}

@Injectable()
export class CollectionsRepository implements Collections {
  private readonly collections: TenantRepository<CarrierCollectionEntity>;
  private readonly lines: TenantRepository<CarrierCollectionDifferenceEntity>;
  private readonly coverage: TenantRepository<CarrierCollectionOrderEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.collections = repositories.for(CarrierCollectionEntity);
    this.lines = repositories.for(CarrierCollectionDifferenceEntity);
    this.coverage = repositories.for(CarrierCollectionOrderEntity);
  }

  async insert(tx: TenantScope, collection: NewCollection): Promise<string> {
    if (!this.collections.inTransaction(tx)) throw new FinanceTransactionRequiredError();
    const collectionId = this.ids.next();
    await this.collections.insert(tx, collectionRowOf(collectionId, collection));
    for (const { category, amount } of collection.lines) {
      await this.lines.insert(tx, { id: this.ids.next(), collectionId, category, amount: String(amount) });
    }
    await this.cover(tx, collectionId, collection);
    return collectionId;
  }

  async find(scope: TenantScope, id: string): Promise<Collection | null> {
    const row = await this.collections.findOne(scope, { id });
    return row === null ? null : this.withLines(scope, row);
  }

  async lock(tx: TenantScope, id: string): Promise<Collection | null> {
    const row = await tenantQuery(tx, this.collections, 'collection')
      .andWhere('collection.id = :id', { id })
      .setLock('pessimistic_write')
      .getOne();
    return row === null ? null : this.withLines(tx, row);
  }

  async newestFirst(scope: TenantScope, window: PageWindow): Promise<readonly Collection[]> {
    const rows = await newestFirst(tenantQuery(scope, this.collections, 'entry'), window).getMany();
    const lines = await this.lines.find(scope, {
      where: { collectionId: In(rows.map(({ id }) => id)) },
      order: { id: 'ASC' },
    });
    return rows.map((row) => collectionOf(row, lines));
  }

  async recapByCarrier(scope: TenantScope, since: Date): Promise<readonly CarrierRecap[]> {
    const paid = 'collection.undoneAt IS NULL AND NOT collection.isOpeningBalance';
    const recaps = await tenantQuery(scope, this.collections, 'collection')
      .select('collection.carrierAccountId', 'carrierAccountId')
      .addSelect(
        `COALESCE(SUM(collection.receivedAmount) FILTER (WHERE ${paid} AND collection.occurredAt >= :since), 0)`,
        'receivedSince',
      )
      .addSelect(
        `(ARRAY_AGG(collection.id ORDER BY collection.occurredAt DESC, collection.id DESC) FILTER (WHERE ${paid}))[1]`,
        'latestId',
      )
      .setParameter('since', since)
      .groupBy('collection.carrierAccountId')
      .getRawMany<RecapRow>();
    const latestIds = recaps.flatMap(({ latestId }) => (latestId === null ? [] : [latestId]));
    const latest = await this.collections.find(scope, { where: { id: In(latestIds) } });
    return recaps.map(({ carrierAccountId, receivedSince, latestId }) => {
      const found = latest.find(({ id }) => id === latestId);
      return {
        carrierAccountId,
        receivedSince: Number(receivedSince),
        latest:
          found === undefined
            ? null
            : { id: found.id, occurredAt: found.occurredAt, receivedAmount: Number(found.receivedAmount) },
      };
    });
  }

  hasOpeningBalance(scope: TenantScope, carrierAccountId: string): Promise<boolean> {
    return this.hasStanding(scope, { carrierAccountId, isOpeningBalance: true });
  }

  hasPayout(scope: TenantScope, carrierAccountId: string): Promise<boolean> {
    return this.hasStanding(scope, { carrierAccountId, isOpeningBalance: false });
  }

  async standingOrderIds(scope: TenantScope, collectionId: string): Promise<readonly string[]> {
    const rows = await this.coverage.find(scope, {
      select: { codOrderId: true },
      where: { collectionId, ...STANDING },
      order: { codOrderId: 'ASC' },
    });
    return rows.map(({ codOrderId }) => codOrderId);
  }

  async standingCoverageOf(scope: TenantScope, { codOrderId, endId }: EndedDelivery): Promise<StandingCoverage | null> {
    const row = await this.coverage.findOne(scope, { codOrderId, endId, ...STANDING });
    return row === null ? null : coverageOf(row);
  }

  async release(tx: TenantScope, coverageId: string, at: Date): Promise<void> {
    await this.coverage.update(tx, { id: coverageId }, { releasedAt: at });
  }

  async undo(tx: TenantScope, { id, at, actorId, note }: CollectionUndoing): Promise<void> {
    await this.collections.update(tx, { id }, { undoneAt: at, undoneById: actorId, undoNote: note });
    await this.coverage.update(tx, { collectionId: id, ...STANDING }, { undoneAt: at });
  }

  private async hasStanding(
    scope: TenantScope,
    kind: Pick<CarrierCollectionEntity, 'carrierAccountId' | 'isOpeningBalance'>,
  ): Promise<boolean> {
    return (await this.collections.count(scope, { ...kind, undoneAt: IsNull() })) > 0;
  }

  private async cover(
    tx: TenantScope,
    collectionId: string,
    { orders, unpaidOrderIds }: Pick<NewCollection, 'orders' | 'unpaidOrderIds'>,
  ): Promise<void> {
    const rows = orders.map(({ id: codOrderId, storeId, endId, amount }) => ({
      ...{ id: this.ids.next(), collectionId, codOrderId, storeId, endId },
      ...{ amount: String(amount), isUnpaid: unpaidOrderIds.has(codOrderId) },
    }));
    for (let from = 0; from < rows.length; from += COVERAGE_ROWS_PER_INSERT) {
      await this.coverage.insertAll(tx, rows.slice(from, from + COVERAGE_ROWS_PER_INSERT));
    }
  }

  private async withLines(scope: TenantScope, row: CarrierCollectionEntity): Promise<Collection> {
    return collectionOf(row, await this.lines.find(scope, { where: { collectionId: row.id }, order: { id: 'ASC' } }));
  }
}
