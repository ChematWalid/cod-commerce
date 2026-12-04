import type { Provider } from '@nestjs/common';
import { DuplicateOrderService } from '../application/duplicate-order.service';
import { PreConfirmService } from '../application/pre-confirm.service';
import { CodOrderRows } from './cod-order-rows.adapter';
import { MerchantOrders } from './merchant-orders.adapter';
import { PreConfirmChecks } from './pre-confirm-checks';
import { SettingsActivityAdapter } from './settings-activity.adapter';

/** The duplicate and pre-confirm use cases over their adapters (D4105, D4110). */
export const DUPLICATE_PROVIDERS: Provider[] = [
  MerchantOrders,
  {
    provide: DuplicateOrderService,
    useFactory: (orders: CodOrderRows, merchant: MerchantOrders, activity: SettingsActivityAdapter) =>
      new DuplicateOrderService({ orders, copies: merchant, placer: merchant, activity }),
    inject: [CodOrderRows, MerchantOrders, SettingsActivityAdapter],
  },
  {
    provide: PreConfirmService,
    useFactory: (orders: CodOrderRows, preConfirm: PreConfirmChecks) => new PreConfirmService({ orders, preConfirm }),
    inject: [CodOrderRows, PreConfirmChecks],
  },
];
