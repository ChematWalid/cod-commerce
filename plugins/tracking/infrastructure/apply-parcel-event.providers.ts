import { ParcelActions, ParcelRepository } from '@cod/plugin-carriers';
import { CarrierSilence } from '@cod/plugin-order-ops';
import { RequestTenantScope, requestContextOf, TenantTransaction } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { ApplyParcelEventService } from '../application/apply-parcel-event.service';
import { CarrierEventsService } from '../application/carrier-events.service';
import { CorrectParcelEndService } from '../application/correct-parcel-end.service';
import { EndCorrection } from '../application/end-correction';
import { ParcelEndIds } from '../application/parcel-end-ids.service';
import { PartialWords } from '../application/partial-words';
import { ParcelMover } from '../application/parcel-mover';
import { RecordedEnds } from '../application/recorded-ends';
import { WordAfterEnd } from '../application/word-after-end';
import type { OpenParcelActions, ScopedTransactions } from '../domain/ports/apply-parcel-event.port';
import { CORRECTED_RETURNS_REGISTRAR } from '../domain/ports/corrected-returns.port';
import { CORRECTED_STOCK_REGISTRAR } from '../domain/ports/corrected-stock.port';
import { RegisteredCorrectedReturns } from './corrected-returns.registry';
import { RegisteredCorrectedStock } from './corrected-stock.registry';
import { ParcelEndActivityAdapter } from './parcel-end-activity.adapter';
import { ParcelAccountsAdapter } from './parcel-accounts.adapter';
import { ParcelEndRepository } from './parcel-end.repository';
import { OutboxParcelEvents } from './parcel-events.outbox';
import { ParcelHistoryRepository } from './parcel-history.repository';
import { TrackedOrdersAdapter } from './tracked-orders.adapter';
import { trackingSignals } from './tracking.signals';

/** Tenancy's transaction, the tenant set in Postgres (ADR 0016 §6). */
export const scopedTransactions = (transactions: TenantTransaction): ScopedTransactions => ({
  run: (scope, work) => {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A tracking scope carries no request context');
    return transactions.run(ctx, scope, (tx) => work(new RequestTenantScope(tx, scope.businessId)));
  },
});

type MoverDeps = [
  ParcelRepository,
  TrackedOrdersAdapter,
  ParcelHistoryRepository,
  ParcelEndRepository,
  OutboxParcelEvents,
  ParcelEndActivityAdapter,
];
type CorrectionDeps = [...MoverDeps, RegisteredCorrectedReturns];
type WordDeps = [
  EndCorrection,
  ParcelRepository,
  TrackedOrdersAdapter,
  ParcelHistoryRepository,
  RecordedEnds,
  RegisteredCorrectedReturns,
  ParcelEndRepository,
  ParcelAccountsAdapter,
  PartialWords,
];
type ApplyDeps = [
  TenantTransaction,
  ParcelRepository,
  ParcelActions,
  TrackedOrdersAdapter,
  ParcelHistoryRepository,
  ParcelEndRepository,
  ParcelAccountsAdapter,
  ParcelMover,
  WordAfterEnd,
];
type CorrectDeps = [
  TenantTransaction,
  ParcelRepository,
  TrackedOrdersAdapter,
  ParcelAccountsAdapter,
  RecordedEnds,
  RegisteredCorrectedReturns,
  EndCorrection,
  RegisteredCorrectedStock,
  CarrierSilence,
  PartialWords,
];

const signals = trackingSignals;
const now = (): Date => new Date();
const openChangesOf = (actions: ParcelActions): OpenParcelActions => ({
  hasOpenChange: async (scope, parcelId) =>
    (await actions.openFor(scope, [parcelId])).some(({ kind }) => kind !== 'refresh'),
});

export const APPLY_PARCEL_EVENT_PROVIDERS: Provider[] = [
  ParcelHistoryRepository,
  ParcelEndRepository,
  TrackedOrdersAdapter,
  OutboxParcelEvents,
  ParcelAccountsAdapter,
  {
    provide: RecordedEnds,
    useFactory: (ends: ParcelEndRepository, history: ParcelHistoryRepository, orders: TrackedOrdersAdapter) =>
      new RecordedEnds({ ends, history, orders, signals: trackingSignals }),
    inject: [ParcelEndRepository, ParcelHistoryRepository, TrackedOrdersAdapter],
  },
  {
    provide: ParcelEndIds,
    useFactory: (parcels: ParcelRepository, orders: TrackedOrdersAdapter, ends: RecordedEnds) =>
      new ParcelEndIds({ parcels, orders, ends }),
    inject: [ParcelRepository, TrackedOrdersAdapter, RecordedEnds],
  },
  RegisteredCorrectedReturns,
  { provide: CORRECTED_RETURNS_REGISTRAR, useExisting: RegisteredCorrectedReturns },
  RegisteredCorrectedStock,
  { provide: CORRECTED_STOCK_REGISTRAR, useExisting: RegisteredCorrectedStock },
  ParcelEndActivityAdapter,
  {
    provide: ParcelMover,
    useFactory: (...[parcels, orders, history, ends, events, activity]: MoverDeps) =>
      new ParcelMover({ parcels, orders, history, ends, events, activity, signals }),
    inject: [
      ParcelRepository,
      TrackedOrdersAdapter,
      ParcelHistoryRepository,
      ParcelEndRepository,
      OutboxParcelEvents,
      ParcelEndActivityAdapter,
    ],
  },
  {
    provide: EndCorrection,
    useFactory: (mover: ParcelMover, ...[parcels, orders, history, ends, events, activity, returns]: CorrectionDeps) =>
      new EndCorrection({ parcels, orders, history, ends, events, activity, returns, signals, now }, mover),
    inject: [
      ParcelMover,
      ParcelRepository,
      TrackedOrdersAdapter,
      ParcelHistoryRepository,
      ParcelEndRepository,
      OutboxParcelEvents,
      ParcelEndActivityAdapter,
      RegisteredCorrectedReturns,
    ],
  },
  {
    provide: PartialWords,
    useFactory: (history: ParcelHistoryRepository, ends: ParcelEndRepository) => new PartialWords({ history, ends }),
    inject: [ParcelHistoryRepository, ParcelEndRepository],
  },
  {
    provide: WordAfterEnd,
    useFactory: (
      ...[corrections, parcels, orders, history, recordedEnds, returns, ends, accounts, partialWords]: WordDeps
    ) =>
      new WordAfterEnd({ parcels, accounts, orders, history, recordedEnds, returns, ends, partialWords }, corrections),
    inject: [
      EndCorrection,
      ParcelRepository,
      TrackedOrdersAdapter,
      ParcelHistoryRepository,
      RecordedEnds,
      RegisteredCorrectedReturns,
      ParcelEndRepository,
      ParcelAccountsAdapter,
      PartialWords,
    ],
  },
  {
    provide: ApplyParcelEventService,
    useFactory: (...deps: ApplyDeps) => {
      const [transactions, parcels, actions, orders, history, ends, accounts, mover, afterEnd] = deps;
      return new ApplyParcelEventService({
        transactions: scopedTransactions(transactions),
        ...{ parcels, accounts, actions: openChangesOf(actions), orders, history, ends, mover, afterEnd, signals, now },
      });
    },
    inject: [
      TenantTransaction,
      ParcelRepository,
      ParcelActions,
      TrackedOrdersAdapter,
      ParcelHistoryRepository,
      ParcelEndRepository,
      ParcelAccountsAdapter,
      ParcelMover,
      WordAfterEnd,
    ],
  },
  {
    provide: CorrectParcelEndService,
    useFactory: (
      ...[
        transactions,
        parcels,
        orders,
        accounts,
        recordedEnds,
        returns,
        corrections,
        stock,
        silence,
        partialWords,
      ]: CorrectDeps
    ) =>
      new CorrectParcelEndService({
        transactions: scopedTransactions(transactions),
        ...{ parcels, orders, accounts, recordedEnds, returns, corrections, stock, silence, partialWords, now },
      }),
    inject: [
      TenantTransaction,
      ParcelRepository,
      TrackedOrdersAdapter,
      ParcelAccountsAdapter,
      RecordedEnds,
      RegisteredCorrectedReturns,
      EndCorrection,
      RegisteredCorrectedStock,
      CarrierSilence,
      PartialWords,
    ],
  },
  {
    provide: CarrierEventsService,
    useFactory: (
      transactions: TenantTransaction,
      parcels: ParcelRepository,
      orders: TrackedOrdersAdapter,
      events: ApplyParcelEventService,
    ) =>
      new CarrierEventsService({
        transactions: scopedTransactions(transactions),
        parcels,
        orders,
        events,
        signals: trackingSignals,
      }),
    inject: [TenantTransaction, ParcelRepository, TrackedOrdersAdapter, ApplyParcelEventService],
  },
];
