import { CodOrderAssignmentReader, CodOrderCarrierWriter } from '@cod/plugin-order-intake';
import { ActionStores, SettingsActivityAdapter } from '@cod/plugin-order-ops';
import { ACTIVITY_ACTIONS, type PermissionKey, toSnowflake } from '@cod/shared';
import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { OrderCarrierService } from '../application/order-carrier.service';
import { CarrierAccountRepository } from './carrier-account.repository';
import { ParcelRepository } from './parcel.repository';

const DISPATCH: PermissionKey = 'orders.dispatch';

/** The per-order carrier over the order actions' reach and activity rows, and intake's `cod_order` (D4117, D5119). */
export const ORDER_CARRIER_PROVIDERS: Provider[] = [
  {
    provide: OrderCarrierService,
    // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
    useFactory: (
      stores: ActionStores,
      reader: CodOrderAssignmentReader,
      writer: CodOrderCarrierWriter,
      accounts: CarrierAccountRepository,
      parcels: ParcelRepository,
      activity: SettingsActivityAdapter,
    ) =>
      new OrderCarrierService<RequestContext>({
        reach: { run: (ctx, work) => stores.run(ctx, DISPATCH, work) },
        orders: {
          find: (scope, id) => reader.factsOf(scope, id, { lock: false }),
          lock: (scope, id) => reader.factsOf(scope, id, { lock: true }),
          setCarrier: (scope, storeIds, id, accountId) => writer.setCarrier(scope, storeIds, id, accountId),
        },
        accounts,
        parcels,
        activity: {
          carrierChanged: (scope, { codOrderId, storeId }) =>
            activity.recordOrder(scope, {
              action: ACTIVITY_ACTIONS.ORDER_UPDATED,
              summary: 'Order carrier changed',
              storeId,
              diff: { codOrderId: toSnowflake(codOrderId), from: null, to: null, changedFields: ['carrierAccountId'] },
            }),
        },
      }),
    inject: [
      ActionStores,
      CodOrderAssignmentReader,
      CodOrderCarrierWriter,
      CarrierAccountRepository,
      ParcelRepository,
      SettingsActivityAdapter,
    ],
  },
];
