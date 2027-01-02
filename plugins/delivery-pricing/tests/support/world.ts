import {
  type DeliveryFeeGroupInput,
  type StoreId,
  toBusinessId,
  toSnowflake,
  toStoreId,
  WILAYA_CODES,
  type WilayaCode,
} from '@cod/shared';
import { AdjustPricesService } from '../../application/adjust-prices.service';
import { CarrierSyncService } from '../../application/carrier-sync.service';
import { DefaultTableService } from '../../application/default-table.service';
import { DeliveryDefaultsConvergeService } from '../../application/delivery-defaults-converge.service';
import { DeleteFeeGroupService } from '../../application/delete-fee-group.service';
import { DuplicateFeeGroupService } from '../../application/duplicate-fee-group.service';
import { FeeGroupReadService } from '../../application/fee-group-read.service';
import { PricingCsvExportService } from '../../application/pricing-csv-export.service';
import { PricingCsvImportService } from '../../application/pricing-csv-import.service';
import type { FeeGroupPorts } from '../../application/fee-group-ports';
import { SaveFeeGroupService } from '../../application/save-fee-group.service';
import { SetCommunePricesService } from '../../application/set-commune-prices.service';
import { SetCommuneRatesService } from '../../application/set-commune-rates.service';
import { ShippingQuoteService } from '../../application/shipping-quote.service';
import { asOperationContext } from '../../domain/ports/operation-context';
import type { PriceNewsPort } from '../../domain/ports/price-news.port';
import type { StoreScope } from '../../domain/store-scope';
import type { CarrierRate } from '../../domain/carrier-prices';
import { CsvPricingFile } from '../../infrastructure/csv-pricing-file';
import { FixedWeights } from '../fakes/fixed-weights';
import {
  FixedCarrierRates,
  FixedStoreDefaults,
  FixedTowns,
  InMemoryFeeGroups,
  inlineTransaction,
} from '../fakes/in-memory-fee-groups';

export const ctx = asOperationContext({});
export const STORE_A1: StoreScope = {
  businessId: toBusinessId('1000000000000000001'),
  storeId: toStoreId(toSnowflake('1000000000000000011')),
};
export const STORE_A2: StoreScope = {
  businessId: STORE_A1.businessId,
  storeId: toStoreId(toSnowflake('1000000000000000012')),
};
export const STORE_B1: StoreScope = {
  businessId: toBusinessId('1000000000000000002'),
  storeId: toStoreId(toSnowflake('1000000000000000021')),
};

export function groupInput(
  fields: Partial<DeliveryFeeGroupInput> = {},
  price: number | null = 600,
): DeliveryFeeGroupInput {
  return {
    name: 'Standard',
    carrierId: null,
    chargeOverweight: false,
    overweightAllowanceKg: 5,
    overweightRate: 50,
    rates: WILAYA_CODES.map((provinceCode: WilayaCode) => ({
      provinceCode,
      homePrice: price,
      deskPrice: null,
      deliveryEnabled: true,
      deskEnabled: true,
    })),
    ...fields,
  };
}

export const newsInto = (told: StoreId[]): PriceNewsPort => ({
  pricesChanged: (_ctx, { storeId }) => {
    told.push(storeId);
    return Promise.resolve();
  },
});

/** The use cases over in-memory ports; Alger (16) has communes 1601 and 1652, Adrar (01) has 101. */
export function world() {
  const groups = new InMemoryFeeGroups();
  const carrier = new FixedCarrierRates(null);
  const storeDefaults = new FixedStoreDefaults();
  const news: StoreId[] = [];
  const ports: FeeGroupPorts = {
    groups,
    transaction: inlineTransaction,
    storeDefaults,
    towns: new FixedTowns({ '16': [1601, 1652], '01': [101] }),
    news: newsInto(news),
  };
  return {
    ports,
    news,
    groups,
    carrier,
    storeDefaults,
    reads: new FeeGroupReadService(ports),
    saving: new SaveFeeGroupService(ports, carrier),
    deleting: new DeleteFeeGroupService(ports),
    communes: new SetCommuneRatesService(ports),
    adjusting: new AdjustPricesService(ports),
    communePrices: new SetCommunePricesService(ports),
    duplicating: new DuplicateFeeGroupService(ports),
    csvExport: new PricingCsvExportService(ports, new CsvPricingFile()),
    csvImport: new PricingCsvImportService(ports, new CsvPricingFile()),
    defaults: new DefaultTableService(ports),
    converge: new DeliveryDefaultsConvergeService(ports),
  };
}

/** The use cases and the shipping quote; Alger's commune 1652 has no reference stop desk, product weights are fixed. */
export function quoteWorld() {
  const groups = new InMemoryFeeGroups();
  const storeDefaults = new FixedStoreDefaults();
  const weights = new FixedWeights();
  const carrier = new FixedCarrierRates(null);
  const ports: FeeGroupPorts = {
    groups,
    transaction: inlineTransaction,
    storeDefaults,
    towns: new FixedTowns({ '16': [1601, 1652], '01': [101] }, new Set([1652])),
    news: newsInto([]),
  };
  return {
    storeDefaults,
    weights,
    carrier,
    saving: new SaveFeeGroupService(ports, carrier),
    communes: new SetCommuneRatesService(ports),
    quotes: new ShippingQuoteService(ports, weights, carrier),
  };
}

/** The use cases and the carrier sync over a carrier answering `rates` (`null` = the no-op default). */
export function syncWorld(rates: readonly CarrierRate[] | null) {
  const groups = new InMemoryFeeGroups();
  const carrier = new FixedCarrierRates(rates);
  const news: StoreId[] = [];
  const ports: FeeGroupPorts = {
    groups,
    transaction: inlineTransaction,
    storeDefaults: new FixedStoreDefaults(),
    towns: new FixedTowns({ '16': [1601, 1652], '01': [101] }),
    news: newsInto(news),
  };
  return {
    news,
    groups,
    carrier,
    saving: new SaveFeeGroupService(ports, carrier),
    communes: new SetCommuneRatesService(ports),
    sync: new CarrierSyncService(ports, carrier),
  };
}
