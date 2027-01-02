import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import { reachedBuyerSql, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { IsNull } from 'typeorm';
import type { PackagingStage } from '../../domain/packaging/packaging-stage';
import type { StockedOrder } from '../../domain/ports/order-stock.port';
import type { PackagingAway, PackagingUse, PackagingUses, WantedPackaging } from '../../domain/ports/packaging.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { GoodsMoveEntity } from '../goods-move.entity';
import { PackagingUseEntity } from './packaging-use.entity';

@Injectable()
export class PackagingUsesRepository implements PackagingUses {
  private readonly uses: TenantRepository<PackagingUseEntity>;
  private readonly moves: TenantRepository<GoodsMoveEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.uses = repositories.for(PackagingUseEntity);
    this.moves = repositories.for(GoodsMoveEntity);
  }

  async orderSentBy({ scope, storeId }: StoreScope, fulfilmentId: string): Promise<string | null> {
    const moves = await this.moves.find(scope, { where: { storeId, fulfilmentId } });
    return moves.every(({ units }) => units > 0) ? (moves[0]?.codOrderId ?? null) : null;
  }

  async awayOf({ scope, storeId }: StoreScope): Promise<ReadonlyMap<string, PackagingAway>> {
    const hasReached = reachedBuyerSql('sent');
    const rows = await tenantQuery(scope, this.uses, 'used')
      .innerJoin('used.order', 'sent')
      .andWhere('used.storeId = :storeId', { storeId })
      .andWhere('used.journalledStage = :away', { away: 'away' satisfies PackagingStage })
      .select('used.packagingId', 'packagingId')
      .addSelect(`(count(*) FILTER (WHERE NOT ${hasReached}))::int`, 'transit')
      .addSelect(`(count(*) FILTER (WHERE ${hasReached}))::int`, 'delivered')
      .groupBy('used.packagingId')
      .getRawMany<PackagingAway & Pick<PackagingUse, 'packagingId'>>();
    return new Map(rows.map(({ packagingId, transit, delivered }) => [packagingId, { transit, delivered }]));
  }

  ofOrder(scope: TenantScope, { codOrderId, storeId }: StockedOrder): Promise<readonly PackagingUse[]> {
    return this.uses.find(scope, { where: { codOrderId, storeId }, order: { packagingId: 'ASC' } });
  }

  async want(
    { scope, storeId }: StoreScope,
    codOrderId: string,
    packagings: readonly WantedPackaging[],
  ): Promise<void> {
    const order = { storeId, codOrderId };
    const known = new Set((await this.ofOrder(scope, order)).map(({ packagingId }) => packagingId));
    if (known.size > 0) await this.uses.update(scope, order, { isWanted: false });
    for (const { packagingId, unitPrice: unitCost } of packagings) {
      const use = { ...order, packagingId };
      if (known.has(packagingId)) await this.wantAgain(scope, use, unitCost);
      else await this.uses.insert(scope, { ...use, id: this.ids.next(), isWanted: true, unitCost });
    }
  }

  private async wantAgain(
    scope: TenantScope,
    use: StockedOrder & Pick<PackagingUse, 'packagingId'>,
    unitCost: number | null,
  ): Promise<void> {
    if (unitCost !== null) {
      await this.uses.update(scope, use, { isWanted: true, unitCost, costFilledAt: null });
      return;
    }
    await this.uses.update(scope, use, { isWanted: true });
    await this.uses.update(scope, { ...use, costFilledAt: IsNull() }, { unitCost: null });
  }

  async journalled(
    scope: TenantScope,
    { codOrderId, storeId }: StockedOrder,
    packagingId: string,
    journalledStage: PackagingStage,
  ): Promise<void> {
    await this.uses.update(scope, { codOrderId, storeId, packagingId }, { journalledStage });
  }
}
