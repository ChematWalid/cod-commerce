import type { OrderProcess, OrderState, RuntimeVendureConfig } from '@vendure/core';

/**
 * The order-ops part of the COD order process (ADR 0009): Task 7 adds the transition deltas (D4111) and the guard,
 * stock and projection hooks. Empty until then, so Vendure keeps order intake's process unchanged.
 */
export const orderOpsProcess: OrderProcess<OrderState> = {};

/**
 * Appends {@link orderOpsProcess} to the order processes. Order intake assigns the whole array and is registered first,
 * so this step runs after it and must push, never assign (D3406).
 */
export function configureOrderOpsProcess(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.orderOptions.process = [...config.orderOptions.process, orderOpsProcess];
  return config;
}
