import type { FulfillmentProcess, FulfillmentState, Injector, RuntimeVendureConfig } from '@vendure/core';
import { FulfilmentStockQueue } from './fulfilment-stock-queue';
import { GoodsMoveRecorder } from './goods-move-recorder';
import { SaleWithinHold } from './sale-within-hold';

interface FulfilmentHooks {
  readonly stockQueue: FulfilmentStockQueue;
  readonly sales: SaleWithinHold;
  readonly goods: GoodsMoveRecorder;
}

let hooks: FulfilmentHooks | undefined;

const hooksOfRunningServer = (): FulfilmentHooks => {
  if (hooks === undefined) throw new Error('The order-ops fulfilment process ran before Vendure initialised it');
  return hooks;
};

export const orderOpsFulfilmentProcess: FulfillmentProcess<FulfillmentState> = {
  init(injector: Injector) {
    hooks = {
      stockQueue: injector.get(FulfilmentStockQueue),
      sales: injector.get(SaleWithinHold),
      goods: injector.get(GoodsMoveRecorder),
    };
  },
  async onTransitionStart(_from, to, data) {
    await hooksOfRunningServer().stockQueue.joinFor(to, data);
  },
  async onTransitionEnd(from, to, data) {
    const { sales, goods } = hooksOfRunningServer();
    await sales.assertFor(from, to, data);
    await goods.record(from, to, data);
  },
};

export function appendOrderOpsFulfilmentProcess(config: RuntimeVendureConfig): RuntimeVendureConfig {
  const { process } = config.shippingOptions;
  if (!process.includes(orderOpsFulfilmentProcess)) {
    config.shippingOptions.process = [...process, orderOpsFulfilmentProcess];
  }
  return config;
}
