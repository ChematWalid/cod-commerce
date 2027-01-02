// The public entry of carriers (P5.S1). The server registers the plugin; a carrier plugin (P5.S4 to S7) imports it and
// registers its adapter through `CARRIER_ADAPTER_REGISTRAR`; tracking (P5.S2) finds accounts through `CarrierAccounts` and calls carriers
// through `CarrierCalls`.
export { CarriersPlugin } from './carriers.plugin';
export { CARRIER_ADAPTER_REGISTRAR, type CarrierAdapterRegistrar } from './application/adapter-registry';
// Returns says what each exchange takes back through `RETURNED_GOODS_REGISTRAR` (P5.S3).
export { RETURNED_GOODS_REGISTRAR, type ReturnedGoodsRegistrar } from './application/returned-goods-registry';
export type { ReturnedGood, ReturnedGoods } from './domain/ports/returned-goods.port';
export type { CarrierAccountRef, PollableAccount } from './infrastructure/carrier-account-directory';
export {
  type CarrierCallFailure,
  type CarrierCallResult,
  CarrierCalls,
  type CarrierWork,
} from './application/carrier-calls';
export type { CarrierCallAccount } from './domain/ports/carrier-call.port';
export { CarrierAccounts } from './infrastructure/carrier-accounts';
export { type CarrierShipment, CarrierShipments } from './infrastructure/carrier-shipments';
// Tracking (P5.S2) reads and writes parcels through `ParcelRepository`, in its own scope and transaction, and runs its
// jobs in a scope from `CarrierWorkerScopes`.
export { ParcelRepository } from './infrastructure/parcel.repository';
export { isDeliveredParcel, isLiveParcel, type ParcelPatch, type ParcelRecord } from './domain/parcel';
export { unansweredOf } from './domain/unanswered';
export { DoubtSettlement } from './application/doubt-settlement';
/** Whether the parcel aliased so may be at its carrier although nobody confirmed it. */
export { parcelUnsettledSql } from './infrastructure/parcel-in-doubt.sql';
/** Whether the dispatch under way asked its carrier already, for the parcel aliased so. */
export { askedByThisDispatchSql } from './infrastructure/dispatch-wait.sql';
export { parcelCheckOf } from './domain/order-agreement';
export { parcelRefOf } from './domain/parcel-ref';
export { waitOf } from './domain/retry-after';
export { CarrierWorkerScopes } from './infrastructure/worker-scopes';
// A carrier plugin's webhook says which tracking numbers it heard, so a parcel we never got one for is found (issue 662).
export { ParcelTakeoverService } from './application/parcel-takeover.service';
// Tracking asks the carrier through `ParcelActions` and says what each answer means in `ParcelActionHandlers` (D5214).
export {
  type ParcelActionRequest,
  ParcelActions,
  type ParcelActionView,
  type StartedParcelActions,
} from './application/parcel-actions.service';
export {
  type ParcelActionAnswer,
  type ParcelActionHandler,
  ParcelActionHandlers,
} from './application/parcel-action-handlers';
export type { ParcelActionEnd, ParcelActionOutcomes } from './domain/parcel-action';
export { STOCK_AVAILABILITY, type StockAvailability, type StockOrder } from './domain/ports/stock-availability.port';
export { DISPATCH_ORIGINS_REGISTRAR, type DispatchOriginsRegistrar } from './application/dispatch-origins.registry';
export type {
  DispatchOrigins,
  OrderOrigin,
  OriginsFound,
  ParcelOrigin,
  ProductBack,
  TakenBackParcel,
  UnitsBackOutcome,
} from './domain/ports/dispatch-origins.port';
export { ownStep, OwnStepError } from './application/own-step';
// The kit a networked adapter is built from (P5.S6): the paced client, the signals, the places, the create gate and the
// signed webhook. See `plugins/carrier-yalidine`.
export { CarrierAdapterKit } from './infrastructure/adapter-kit/carrier-adapter-kit';
export {
  CarrierApi,
  type CarrierApiOptions,
  type CarrierRequest,
  type CarrierSend,
  isAboutAccount,
  isPdf,
  type RequestRate,
} from './infrastructure/adapter-kit/carrier-api';
export { beforeCreate, rejectedParcel, type RejectedParcel } from './infrastructure/adapter-kit/before-create';
export {
  type CarrierWebhookFormat,
  type SignedWebhookPorts,
  SignedWebhookHandler,
} from './infrastructure/adapter-kit/signed-webhook.handler';
export { connectOnlyAdapter } from './infrastructure/adapter-kit/connect-only.adapter';
export { seedProblems } from './infrastructure/adapter-kit/adapter.signals';
export { LABEL_SITE_WAIT_MS } from './domain/adapter-kit';
export type { AdapterOperation, AdapterProblem, AdapterSignals } from './domain/ports/adapter-signals.port';
export type { CarrierPlaces } from './domain/ports/carrier-places.port';
export type { CarrierProductOwner, CarrierProducts } from './domain/ports/carrier-products.port';
export type { CreateGate } from './domain/ports/create-gate.port';
export type { RequestPace } from './domain/ports/request-pace.port';
