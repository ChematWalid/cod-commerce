import type { Provider } from '@nestjs/common';
import { ManualOrderService } from '../application/create/manual-order.service';
import { DuplicateOrderService } from '../application/duplicate-order.service';
import { PreConfirmService } from '../application/pre-confirm.service';
import { CodOrderRows } from './cod-order-rows.adapter';
import { PgDashboardOrderRequests } from './dashboard-order-request.repository';
import { MerchantOrders } from './merchant-orders.adapter';
import { PreConfirmChecks } from './pre-confirm-checks';
import { SettingsActivityAdapter } from './settings-activity.adapter';

/** The create, duplicate and pre-confirm use cases over their adapters (D4105, D4110, D4300). */
export const DUPLICATE_PROVIDERS: Provider[] = [
  MerchantOrders,
  PgDashboardOrderRequests,
  {
    provide: DuplicateOrderService,
    useFactory: (
      orders: CodOrderRows,
      merchant: MerchantOrders,
      activity: SettingsActivityAdapter,
      requests: PgDashboardOrderRequests,
    ) => new DuplicateOrderService({ orders, copies: merchant, placer: merchant, activity, requests }),
    inject: [CodOrderRows, MerchantOrders, SettingsActivityAdapter, PgDashboardOrderRequests],
  },
  {
    provide: ManualOrderService,
    useFactory: (
      orders: CodOrderRows,
      placer: MerchantOrders,
      activity: SettingsActivityAdapter,
      requests: PgDashboardOrderRequests,
    ) => new ManualOrderService({ orders, placer, activity, requests }),
    inject: [CodOrderRows, MerchantOrders, SettingsActivityAdapter, PgDashboardOrderRequests],
  },
  {
    provide: PreConfirmService,
    useFactory: (orders: CodOrderRows, preConfirm: PreConfirmChecks) => new PreConfirmService({ orders, preConfirm }),
    inject: [CodOrderRows, PreConfirmChecks],
  },
];
