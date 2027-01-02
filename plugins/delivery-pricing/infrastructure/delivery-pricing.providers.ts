import { TOWN_DIRECTORY } from '@cod/plugin-geo';
import { type SnowflakeIdGeneratorPort, SNOWFLAKE_ID_GENERATOR, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { AdjustPricesService } from '../application/adjust-prices.service';
import { type CarrierPriceSyncRegistrar, CarrierPriceSyncRegistry } from '../application/carrier-price-sync.registry';
import { CarrierSyncService } from '../application/carrier-sync.service';
import { DefaultTableService } from '../application/default-table.service';
import { DeleteFeeGroupService } from '../application/delete-fee-group.service';
import { DeliveryDefaultsConvergeService } from '../application/delivery-defaults-converge.service';
import { DuplicateFeeGroupService } from '../application/duplicate-fee-group.service';
import type { FeeGroupPorts } from '../application/fee-group-ports';
import { FeeGroupReadService } from '../application/fee-group-read.service';
import { PricingCsvExportService } from '../application/pricing-csv-export.service';
import { PricingCsvImportService } from '../application/pricing-csv-import.service';
import { SaveFeeGroupService } from '../application/save-fee-group.service';
import { SetCommunePricesService } from '../application/set-commune-prices.service';
import { SetCommuneRatesService } from '../application/set-commune-rates.service';
import { ShippingQuoteService } from '../application/shipping-quote.service';
import { TownAvailabilityService } from '../application/town-availability.service';
import {
  CARRIER_PRICE_SYNC,
  CARRIER_PRICE_SYNC_REGISTRAR,
  FEE_GROUP_PORTS,
  FEE_GROUP_REPOSITORY,
  FEE_GROUP_TRANSACTION,
  PRICE_NEWS,
  PRICING_CSV,
  PRODUCT_WEIGHTS,
  SERVED_STORES,
  STORE_DEFAULTS,
  TOWNS,
} from '../application/tokens';
import type { CarrierPriceSyncPort } from '../domain/ports/carrier-price-sync.port';
import type { FeeGroupRepositoryPort } from '../domain/ports/fee-group-repository.port';
import type { PriceNewsPort } from '../domain/ports/price-news.port';
import type { PricingCsvPort } from '../domain/ports/pricing-csv.port';
import type { ProductWeightsPort } from '../domain/ports/product-weights.port';
import type { ServedStoresPort } from '../domain/ports/served-stores.port';
import type { StoreDefaultsPort } from '../domain/ports/store-defaults.port';
import type { TownDirectoryPort } from '../domain/ports/town-directory.port';
import type { TransactionPort } from '../domain/ports/transaction.port';
import { CatalogProductWeights } from './catalog-product-weights.adapter';
import { CsvPricingFile } from './csv-pricing-file';
import { DeliveryPricingLifecycleHook } from './delivery-pricing-lifecycle.hook';
import { OtelDeliveryQuoteSignals } from './delivery-quote.signals';
import { DeliveryFeeGroupReferenceCheck } from './fee-group-reference.check';
import { OffersShippingQuoteAdapter } from './offers-shipping-quote.adapter';
import { PriceNewsOutbox } from './price-news.outbox';
import { TenancyServedStores } from './tenancy-served-stores.adapter';
import { TenancyStoreDefaults } from './tenancy-store-defaults.adapter';
import { DeliveryTownAvailabilitySource } from './town-availability.source';
import { TransactionAdapter } from './transaction.adapter';
import { TypeOrmFeeGroupRepository } from './typeorm-fee-group.repository';

/** A use case built from the port bundle. */
const useCase = (type: new (ports: FeeGroupPorts) => object): Provider => ({
  provide: type,
  useFactory: (ports: FeeGroupPorts) => new type(ports),
  inject: [FEE_GROUP_PORTS],
});

/**
 * Wires the fee-group use cases to their adapters; geo's town directory checks the communes (D3125) and the catalog's
 * weight reader weighs a parcel (D3119). The reference check and the lifecycle hook register themselves on tenancy's
 * seams at bootstrap (D3111), the offers adapter on the offers' shipping quote seam (D2423) and the town availability
 * source on geo's narrowing seam (D3135). The carrier price sync answers nothing, no
 * carrier account is held and no volume is billed, until the carriers plugin registers its port (D3136, D5116).
 */
export const DELIVERY_PRICING_PROVIDERS: Provider[] = [
  { provide: FEE_GROUP_TRANSACTION, useClass: TransactionAdapter },
  { provide: STORE_DEFAULTS, useClass: TenancyStoreDefaults },
  { provide: TOWNS, useExisting: TOWN_DIRECTORY },
  { provide: PRICE_NEWS, useClass: PriceNewsOutbox },
  { provide: PRODUCT_WEIGHTS, useClass: CatalogProductWeights },
  {
    provide: FEE_GROUP_REPOSITORY,
    useFactory: (factory: TenantRepositoryFactory, ids: SnowflakeIdGeneratorPort) =>
      new TypeOrmFeeGroupRepository(factory, ids),
    inject: [TenantRepositoryFactory, SNOWFLAKE_ID_GENERATOR],
  },
  {
    provide: FEE_GROUP_PORTS,
    useFactory: (
      ...[groups, transaction, storeDefaults, towns, news]: [
        FeeGroupRepositoryPort,
        TransactionPort,
        StoreDefaultsPort,
        TownDirectoryPort,
        PriceNewsPort,
      ]
    ): FeeGroupPorts => ({ groups, transaction, storeDefaults, towns, news }),
    inject: [FEE_GROUP_REPOSITORY, FEE_GROUP_TRANSACTION, STORE_DEFAULTS, TOWNS, PRICE_NEWS],
  },
  useCase(FeeGroupReadService),
  {
    provide: SaveFeeGroupService,
    useFactory: (ports: FeeGroupPorts, carriers: CarrierPriceSyncPort) => new SaveFeeGroupService(ports, carriers),
    inject: [FEE_GROUP_PORTS, CARRIER_PRICE_SYNC],
  },
  useCase(DeleteFeeGroupService),
  useCase(SetCommuneRatesService),
  useCase(AdjustPricesService),
  useCase(SetCommunePricesService),
  useCase(DuplicateFeeGroupService),
  { provide: PRICING_CSV, useClass: CsvPricingFile },
  {
    provide: PricingCsvExportService,
    useFactory: (ports: FeeGroupPorts, csv: PricingCsvPort) => new PricingCsvExportService(ports, csv),
    inject: [FEE_GROUP_PORTS, PRICING_CSV],
  },
  {
    provide: PricingCsvImportService,
    useFactory: (ports: FeeGroupPorts, csv: PricingCsvPort) => new PricingCsvImportService(ports, csv),
    inject: [FEE_GROUP_PORTS, PRICING_CSV],
  },
  useCase(DefaultTableService),
  useCase(DeliveryDefaultsConvergeService),
  {
    provide: ShippingQuoteService,
    useFactory: (
      ports: FeeGroupPorts,
      weights: ProductWeightsPort,
      carriers: CarrierPriceSyncPort,
      signals: OtelDeliveryQuoteSignals,
    ) => new ShippingQuoteService(ports, weights, carriers, signals),
    inject: [FEE_GROUP_PORTS, PRODUCT_WEIGHTS, CARRIER_PRICE_SYNC, OtelDeliveryQuoteSignals],
  },
  OtelDeliveryQuoteSignals,
  { provide: CARRIER_PRICE_SYNC, useClass: CarrierPriceSyncRegistry },
  {
    provide: CARRIER_PRICE_SYNC_REGISTRAR,
    useFactory: (registry: CarrierPriceSyncRegistry): CarrierPriceSyncRegistrar => ({
      register: (port) => {
        registry.register(port);
      },
    }),
    inject: [CARRIER_PRICE_SYNC],
  },
  {
    provide: CarrierSyncService,
    useFactory: (ports: FeeGroupPorts, carrier: CarrierPriceSyncPort) => new CarrierSyncService(ports, carrier),
    inject: [FEE_GROUP_PORTS, CARRIER_PRICE_SYNC],
  },
  { provide: SERVED_STORES, useClass: TenancyServedStores },
  {
    provide: TownAvailabilityService,
    useFactory: (ports: FeeGroupPorts, stores: ServedStoresPort) => new TownAvailabilityService(ports, stores),
    inject: [FEE_GROUP_PORTS, SERVED_STORES],
  },
  DeliveryFeeGroupReferenceCheck,
  DeliveryPricingLifecycleHook,
  OffersShippingQuoteAdapter,
  DeliveryTownAvailabilitySource,
];
