import type { FulfillmentProcess, FulfillmentState, Injector, RuntimeVendureConfig } from '@vendure/core';
import { GoodsMoveRecorder } from './goods-move-recorder';

let recorder: GoodsMoveRecorder | undefined;

const recorderOfRunningServer = (): GoodsMoveRecorder => {
  if (recorder === undefined) throw new Error('The order-ops fulfilment process ran before Vendure initialised it');
  return recorder;
};

export const orderOpsFulfilmentProcess: FulfillmentProcess<FulfillmentState> = {
  init(injector: Injector) {
    recorder = injector.get(GoodsMoveRecorder);
  },
  onTransitionEnd: (from, to, data) => recorderOfRunningServer().record(from, to, data),
};

export function appendOrderOpsFulfilmentProcess(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.shippingOptions.process = [...config.shippingOptions.process, orderOpsFulfilmentProcess];
  return config;
}
