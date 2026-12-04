// The public entry of the order intake: only the server registers the plugin and runs its channel converge on
// `migrate` (D3407); the spam plugin registers its evaluator in the gate registry (D4501) and reviews holds through
// `HoldReview` (D4500) and reads past orders for its rule backtest through `OrderSamples` (D4606); the storefront
// app calls its REST routes through the same-origin relay (ADR 0017) and never imports it.
export { OrderIntakePlugin } from './order-intake.plugin';
export type { OrderIntakePluginOptions } from './infrastructure/plugin-options';
export { asOperationContext, type OperationContext } from './domain/ports/operation-context.port';
export { type OrderChannelConvergeFailure, OrderChannelConvergeFailedError } from './domain/errors';
export {
  type OrderChannelConvergeReport,
  OrderChannelConvergeService,
} from './infrastructure/vendure/order-channel-converge.service';
export { VISITOR_EVENT_SCHEMA } from './infrastructure/visitor-event-schema';
export { VisitorFlushService } from './application/visitor-flush.service';
export type { SpamGate } from './domain/spam-gate';
export { SpamGateRegistry } from './infrastructure/spam-gate.registry';
export { HoldReview } from './application/hold-review';
export { type OrderSample, type OrderSampleQuery, OrderSamples } from './infrastructure/order-samples.repository';
