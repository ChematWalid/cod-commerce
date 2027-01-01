import {
  defaultFulfillmentProcess,
  type FulfillmentProcess,
  type FulfillmentState,
  type Injector,
  type RuntimeVendureConfig,
} from '@vendure/core';
import { FulfilmentCancelGuard } from './fulfilment-cancel-guard';
import { FulfilmentPlacing } from './fulfilment-placing';
import { FulfilmentStockQueue } from './fulfilment-stock-queue';
import { GoodsMoveRecorder } from './goods-move-recorder';
import { SaleWithinHold } from './sale-within-hold';

interface FulfilmentHooks {
  readonly cancels: FulfilmentCancelGuard;
  readonly stockQueue: FulfilmentStockQueue;
  readonly sales: SaleWithinHold;
  readonly goods: GoodsMoveRecorder;
  readonly placing: FulfilmentPlacing;
}

let hooks: FulfilmentHooks | undefined;

const hooksOfRunningServer = (): FulfilmentHooks => {
  if (hooks === undefined) throw new Error('The order-ops fulfilment process ran before Vendure initialised it');
  return hooks;
};

export const orderOpsFulfilmentProcess: FulfillmentProcess<FulfillmentState> = {
  init(injector: Injector) {
    hooks = {
      cancels: injector.get(FulfilmentCancelGuard),
      stockQueue: injector.get(FulfilmentStockQueue),
      sales: injector.get(SaleWithinHold),
      goods: injector.get(GoodsMoveRecorder),
      placing: injector.get(FulfilmentPlacing),
    };
  },
  async onTransitionStart(_from, to, data) {
    const { cancels, stockQueue } = hooksOfRunningServer();
    const refusal = await cancels.refusalOf(to, data);
    if (refusal !== undefined) return refusal;
    await stockQueue.joinFor(to, data);
    return undefined;
  },
  async onTransitionEnd(from, to, data) {
    const { sales, goods, placing } = hooksOfRunningServer();
    await sales.assertFor(from, to, data);
    await goods.record(from, to, data);
    await placing.placeFor(to, data);
  },
};

export function configureFulfilmentProcess(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.shippingOptions.process = [defaultFulfillmentProcess, orderOpsFulfilmentProcess];
  return config;
}
