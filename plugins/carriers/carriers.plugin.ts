import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { CarrierAccountRepository } from './infrastructure/carrier-account.repository';
import { CARRIERS_ENTITIES } from './infrastructure/carriers-entities';
import { DispatchBatchRepository } from './infrastructure/dispatch-batch.repository';
import { ParcelRepository } from './infrastructure/parcel.repository';

/**
 * Carriers (P5.S1): the delivery companies a business connected and the parcels it handed them (D5100). This module
 * only wires the layers.
 */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin],
  entities: CARRIERS_ENTITIES,
  providers: [CarrierAccountRepository, DispatchBatchRepository, ParcelRepository],
  compatibility: '^3.8.0',
})
// A Vendure plugin is a decorated class; its body stays empty when its metadata is the whole plugin.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class CarriersPlugin {}
