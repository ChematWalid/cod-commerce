import { CarrierAccountEntity } from './carrier-account.entity';
import { CarrierProductEntity } from './carrier-product.entity';
import { DispatchBatchEntity } from './dispatch-batch.entity';
import { ParcelActionEntity } from './parcel-action.entity';
import { ParcelEntity } from './parcel.entity';

/** Every table carriers owns; the plugin registers exactly these. */
export const CARRIERS_ENTITIES = [
  CarrierAccountEntity,
  DispatchBatchEntity,
  ParcelEntity,
  ParcelActionEntity,
  CarrierProductEntity,
];
