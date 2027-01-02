import type { Injector, OrderProcess, RuntimeVendureConfig } from '@vendure/core';
import { noteMoveRefusal } from './order-ops-action.context';
import { OrderOpsTransitions } from './order-ops-transitions';

let hooks: OrderOpsTransitions | undefined;

const hooksOf = (): OrderOpsTransitions => {
  if (hooks === undefined) throw new Error('The order-ops process ran before Vendure initialised it');
  return hooks;
};

/**
 * The order-ops part of the COD order process (ADR 0009 §1, D4111), merged after Vendure's default process and order
 * intake's. Only deltas are declared: Vendure concatenates a state's moves without de-duplicating, so a state intake or
 * the default already lists is not repeated. `replace` drops the defaults COD has no use for: an authorized COD
 * payment is only ever placed (`→ Pending`, in intake's transaction; its stock is never ours to release), and a
 * shipped, partly shipped or delivered order is never cancelled or modified (a carrier problem is a return).
 * `onTransitionStart` refuses a move that cannot happen; `onTransitionEnd` runs the effects in the transition's own
 * transaction ({@link OrderOpsTransitions}).
 */
export const orderOpsProcess: OrderProcess<'Returned'> = {
  transitions: {
    PaymentAuthorized: { to: ['Pending'], mergeStrategy: 'replace' },
    Scheduled: { to: ['Pending', 'Confirmed', 'Cancelled'] },
    Confirmed: { to: ['Pending', 'Cancelled', 'PartiallyShipped', 'Shipped'] },
    Cancelled: { to: ['Pending'] },
    PartiallyShipped: { to: ['Shipped', 'PartiallyDelivered', 'Delivered'], mergeStrategy: 'replace' },
    // `Confirmed` only through an undispatch (P5.S2): no action offers it, and the guard wants no live fulfilment.
    Shipped: { to: ['PartiallyDelivered', 'Delivered', 'Returned', 'Confirmed'], mergeStrategy: 'replace' },
    PartiallyDelivered: { to: ['Delivered'], mergeStrategy: 'replace' },
    Delivered: { to: ['Shipped'], mergeStrategy: 'replace' },
    Returned: { to: ['Shipped'] },
  },
  init(injector: Injector) {
    hooks = injector.get(OrderOpsTransitions);
  },
  onTransitionStart: async (from, to, data) => {
    const refusal = await hooksOf().refusalOf(from, to, data);
    if (refusal !== undefined) noteMoveRefusal(String(data.order.id), refusal);
    return refusal;
  },
  onTransitionEnd: (from, to, data) => hooksOf().afterMove(from, to, data),
};

/**
 * Appends {@link orderOpsProcess} to the order processes. Order intake assigns the whole array and is registered first,
 * so this step runs after it and must push, never assign (D3406).
 */
export function configureOrderOpsProcess(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.orderOptions.process = [...config.orderOptions.process, orderOpsProcess];
  return config;
}
