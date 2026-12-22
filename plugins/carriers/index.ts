// The public entry of carriers (P5.S1). The server registers the plugin; a carrier plugin (P5.S4 to S7) imports it and
// registers its adapter through `CARRIER_ADAPTER_REGISTRAR`; tracking (P5.S2) finds accounts through `CarrierAccounts`.
export { CarriersPlugin } from './carriers.plugin';
export { CARRIER_ADAPTER_REGISTRAR, type CarrierAdapterRegistrar } from './application/adapter-registry';
export type { CarrierAccountRef } from './infrastructure/carrier-account-directory';
export { CarrierAccounts, type CarrierCallAccount } from './infrastructure/carrier-accounts';
