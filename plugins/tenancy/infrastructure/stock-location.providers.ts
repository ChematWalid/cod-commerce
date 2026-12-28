import type { Provider } from '@nestjs/common';
import { StockLocationConvergeService } from '../application/stock-location-converge.service';
import type { TenancyPorts } from '../application/tenancy-ports';
import { STOCK_LEVEL_SEED, TENANCY_PORTS, TENANT_STORES } from '../application/tokens';
import { BusinessStoreDirectory } from '../domain/ports/business-store-directory.port';
import type { StockLevelSeedPort } from '../domain/ports/stock-level-seed.port';
import { StoreStockLocations } from '../domain/ports/store-stock-locations.port';
import type { TenantStoresPort } from '../domain/ports/tenant-stores.port';
import { TenantStoreStockLocations } from './store-stock-locations.adapter';
import { VendureStockLevelSeed } from './vendure-stock-level-seed';

export const stockLocationProviders: Provider[] = [
  { provide: StoreStockLocations, useClass: TenantStoreStockLocations },
  { provide: STOCK_LEVEL_SEED, useClass: VendureStockLevelSeed },
  {
    provide: StockLocationConvergeService,
    useFactory: (
      ...[ports, directory, stores, seeds]: [TenancyPorts, BusinessStoreDirectory, TenantStoresPort, StockLevelSeedPort]
    ) =>
      new StockLocationConvergeService({
        directory,
        stores,
        seeds,
        channels: ports.channels,
        transaction: ports.transaction,
      }),
    inject: [TENANCY_PORTS, BusinessStoreDirectory, TENANT_STORES, STOCK_LEVEL_SEED],
  },
];
