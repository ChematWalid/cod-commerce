import { type BusinessId, type Snowflake, toSnowflake } from '@cod/shared';
import {
  type StockLocationConvergeFailure,
  StockLocationConvergeFailedError,
  StoreNotFoundError,
} from '../domain/errors';
import { type BusinessStoreDirectory, MAX_BUSINESS_PAGE_SIZE } from '../domain/ports/business-store-directory.port';
import type { ChannelProvisionerPort } from '../domain/ports/channel-provisioner.port';
import type { OperationContext } from '../domain/ports/operation-context';
import type { StockLevelSeedPort } from '../domain/ports/stock-level-seed.port';
import type { TenantStoresPort } from '../domain/ports/tenant-stores.port';
import type { TransactionPort } from '../domain/ports/transaction.port';
import type { Store, StoreAccess } from '../domain/store';

export interface StockLocationConvergeReport {
  readonly stores: number;
  readonly located: number;
  readonly levels: number;
}

export interface StockLocationConvergePorts {
  readonly directory: BusinessStoreDirectory;
  readonly stores: TenantStoresPort;
  readonly channels: ChannelProvisionerPort;
  readonly transaction: TransactionPort;
  readonly seeds: StockLevelSeedPort;
}

interface BusinessStore {
  readonly businessId: BusinessId;
  readonly store: StoreAccess;
}

interface Located {
  readonly stockLocationId: number;
  readonly isNew: boolean;
}

const BEFORE_THE_FIRST_VARIANT = 0;

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : 'unknown error');

export class StockLocationConvergeService {
  constructor(private readonly ports: StockLocationConvergePorts) {}

  async convergeAll(ctx: OperationContext): Promise<StockLocationConvergeReport> {
    const failures: StockLocationConvergeFailure[] = [];
    const report = { stores: 0, located: 0, levels: 0 };
    for await (const { businessId, store } of this.everyStore(ctx)) {
      report.stores += 1;
      try {
        const { stockLocationId, isNew } = await this.locate(ctx, businessId, store);
        if (isNew) report.located += 1;
        report.levels += await this.seedLevels(ctx, store.channelId, stockLocationId);
      } catch (error: unknown) {
        failures.push({ businessId, storeId: store.id, reason: reasonOf(error) });
      }
    }
    if (failures.length > 0) throw new StockLocationConvergeFailedError(report.stores, failures);
    return report;
  }

  private async *everyStore(ctx: OperationContext): AsyncGenerator<BusinessStore> {
    let afterBusinessId: Snowflake | undefined;
    for (;;) {
      const page = await this.ports.directory.allBusinessIds(ctx, afterBusinessId, MAX_BUSINESS_PAGE_SIZE);
      for (const { id: businessId } of page) {
        for (const store of await this.ports.directory.storesOf(ctx, businessId)) yield { businessId, store };
      }
      const last = page.at(-1);
      if (last === undefined) return;
      afterBusinessId = toSnowflake(last.id);
    }
  }

  private async locate(
    ctx: OperationContext,
    businessId: BusinessId,
    { id, channelId }: StoreAccess,
  ): Promise<Located> {
    const beforeLock = await this.storeOf(ctx, businessId, id);
    if (beforeLock.stockLocationId !== null) return { stockLocationId: beforeLock.stockLocationId, isNew: false };
    return this.ports.transaction.run(ctx, async (tx) => {
      await this.ports.seeds.blockNewVariantsUntilCommit(tx, channelId);
      const underLock = await this.storeOf(tx, businessId, id);
      if (underLock.stockLocationId !== null) return { stockLocationId: underLock.stockLocationId, isNew: false };
      const stockLocationId = await this.ports.channels.createStockLocation(tx, channelId, underLock.name);
      await this.ports.stores.update(tx, businessId, id, { stockLocationId });
      return { stockLocationId, isNew: true };
    });
  }

  private async seedLevels(ctx: OperationContext, channelId: number, stockLocationId: number): Promise<number> {
    let levels = 0;
    let afterVariantId: number | null = BEFORE_THE_FIRST_VARIANT;
    while (afterVariantId !== null) {
      const page = await this.ports.seeds.seedPage(ctx, { channelId, stockLocationId, afterVariantId });
      levels += page.seeded;
      afterVariantId = page.lastVariantId;
    }
    return levels;
  }

  private async storeOf(ctx: OperationContext, businessId: BusinessId, id: Store['id']): Promise<Store> {
    const store = await this.ports.stores.find(ctx, businessId, id);
    if (store === undefined) throw new StoreNotFoundError();
    return store;
  }
}
