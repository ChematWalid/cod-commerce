import type { Provider } from '@nestjs/common';
import { ManualOrderService } from '../application/create/manual-order.service';
import { DuplicateOrderService } from '../application/duplicate-order.service';
import { PreConfirmService } from '../application/pre-confirm.service';
import { ORDER_OPS_SIGNALS, type OrderFlowSignals } from '../domain/ports/order-signals.port';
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
    // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
    useFactory: (
      orders: CodOrderRows,
      merchant: MerchantOrders,
      activity: SettingsActivityAdapter,
      requests: PgDashboardOrderRequests,
      signals: OrderFlowSignals,
    ) => new DuplicateOrderService({ orders, copies: merchant, placer: merchant, activity, requests, signals }),
    inject: [CodOrderRows, MerchantOrders, SettingsActivityAdapter, PgDashboardOrderRequests, ORDER_OPS_SIGNALS],
  },
  {
    provide: ManualOrderService,
    // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
    useFactory: (
      orders: CodOrderRows,
      placer: MerchantOrders,
      activity: SettingsActivityAdapter,
      requests: PgDashboardOrderRequests,
      signals: OrderFlowSignals,
    ) => new ManualOrderService({ orders, placer, activity, requests, signals }),
    inject: [CodOrderRows, MerchantOrders, SettingsActivityAdapter, PgDashboardOrderRequests, ORDER_OPS_SIGNALS],
  },
  {
    provide: PreConfirmService,
    useFactory: (orders: CodOrderRows, preConfirm: PreConfirmChecks) => new PreConfirmService({ orders, preConfirm }),
    inject: [CodOrderRows, PreConfirmChecks],
  },
];
