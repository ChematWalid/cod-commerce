import type { FulfillmentProcess, FulfillmentState, Injector, RuntimeVendureConfig } from '@vendure/core';
import { GoodsMoveRecorder } from './goods-move-recorder';
import { SaleWithinHold } from './sale-within-hold';

interface FulfilmentHooks {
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
    hooks = { sales: injector.get(SaleWithinHold), goods: injector.get(GoodsMoveRecorder) };
  },
  async onTransitionEnd(from, to, data) {
    const { sales, goods } = hooksOfRunningServer();
    await sales.assertFor(from, to, data);
    await goods.record(from, to, data);
  },
};

export function appendOrderOpsFulfilmentProcess(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.shippingOptions.process = [...config.shippingOptions.process, orderOpsFulfilmentProcess];
  return config;
}
