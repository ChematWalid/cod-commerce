/** DI tokens of the fee-group ports; the use cases receive them bundled as {@link FEE_GROUP_PORTS}. */
export const FEE_GROUP_REPOSITORY = Symbol('delivery-pricing.FeeGroupRepository');
export const FEE_GROUP_TRANSACTION = Symbol('delivery-pricing.Transaction');
export const STORE_DEFAULTS = Symbol('delivery-pricing.StoreDefaults');
export const PRICE_NEWS = Symbol('delivery-pricing.PriceNews');
export const TOWNS = Symbol('delivery-pricing.Towns');
export const FEE_GROUP_PORTS = Symbol('delivery-pricing.FeeGroupPorts');
export const PRODUCT_WEIGHTS = Symbol('delivery-pricing.ProductWeights');
export const SERVED_STORES = Symbol('delivery-pricing.ServedStores');
export const CARRIER_PRICE_SYNC = Symbol('delivery-pricing.CarrierPriceSync');
/** The register-only view the carriers plugin injects (D5116). */
export const CARRIER_PRICE_SYNC_REGISTRAR = Symbol('delivery-pricing.CarrierPriceSyncRegistrar');
export const PRICING_CSV = Symbol('delivery-pricing.PricingCsv');
