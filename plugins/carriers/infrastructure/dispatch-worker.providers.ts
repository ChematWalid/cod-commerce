import { ProductParcelFactsReader } from '@cod/plugin-catalog';
import { CodOrderDispatchReader } from '@cod/plugin-order-intake';
import { JobReconciler, PlatformQueues } from '@cod/plugin-platform-jobs';
import { DISPATCH_BACKLOG_SOURCE, toBusinessId } from '@cod/shared';
import { Injectable, type OnModuleInit, type Provider } from '@nestjs/common';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { CarrierCalls } from '../application/carrier-calls';
import { CarrierHandover } from '../application/carrier-handover';
import { RegisteredReturnedGoods, RETURNED_GOODS_REGISTRAR } from '../application/returned-goods-registry';
import { DoubtSettlement } from '../application/doubt-settlement';
import { LookupTurns } from '../application/lookup-turns';
import { OverdueDispatches } from '../application/overdue-dispatches.service';
import { ParcelSettlement } from '../application/parcel-settlement';
import { ParcelSteps } from '../application/parcel-steps';
import { SentVersion } from '../application/sent-version';
import { ParcelTakeoverService } from '../application/parcel-takeover.service';
import { RunDispatchService } from '../application/run-dispatch.service';
import { RunParcelActionService } from '../application/run-parcel-action.service';
import type { DispatchJob } from '../domain/ports/dispatch-job.port';
import type { ParcelActionJob } from '../domain/ports/parcel-action.port';
import { CarrierAccountRepository } from './carrier-account.repository';
import { OutboxDispatchAnnouncer } from './dispatch-announcer';
import { DISPATCH_QUEUE, DispatchQueue } from './dispatch.queue';
import { DispatchReconcileSource } from './dispatch.reconcile-source';
import { DispatchScan } from './dispatch.scan';
import { carrierSignals } from './carriers.signals';
import { OrderOpsFulfilments } from './order-fulfilments.adapter';
import { ParcelActionReconcileSource } from './parcel-action.reconcile-source';
import { ParcelRepository } from './parcel.repository';
import { TenantScopedTransactions } from './tenant-scoped-transactions';
import { UnconfirmedParcelRepository } from './unconfirmed-parcel.repository';
import { CarrierWorkerScopes } from './worker-scopes';

const now = (): Date => new Date();

/** Starts the worker side: the queue's processor and the reconciler's sources of rows whose job was lost. */
@Injectable()
export class DispatchRegistration implements OnModuleInit {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly queues: PlatformQueues,
    private readonly reconciler: JobReconciler,
    private readonly scan: DispatchScan,
    private readonly scopes: CarrierWorkerScopes,
    private readonly parcels: ParcelRepository,
    private readonly runner: RunDispatchService,
    private readonly actions: RunParcelActionService,
    private readonly actionSource: ParcelActionReconcileSource,
  ) {}

  onModuleInit(): void {
    this.queues.define<DispatchJob | ParcelActionJob>(DISPATCH_QUEUE, async (job) => {
      const scope = await this.scopes.of(toBusinessId(job.businessId));
      await ('kind' in job ? this.actions.run(scope, job) : this.runner.run(scope, job));
    });
    this.reconciler.registerSource(new DispatchReconcileSource(this.scan, this.scopes, this.parcels, this.runner));
    this.reconciler.registerSource(this.actionSource);
  }
}

const SETTLEMENT: Provider = {
  provide: ParcelSettlement,
  useFactory: (steps: ParcelSteps) => new ParcelSettlement(steps),
  inject: [ParcelSteps],
};

const HANDOVER: Provider = {
  provide: CarrierHandover,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    calls: CarrierCalls,
    adapters: CarrierAdapterRegistry,
    orders: CodOrderDispatchReader,
    products: ProductParcelFactsReader,
    parcels: ParcelRepository,
    returnedGoods: RegisteredReturnedGoods,
  ) => new CarrierHandover({ calls, adapters, orders, products, parcels, returnedGoods, signals: carrierSignals, now }),
  inject: [
    CarrierCalls,
    CarrierAdapterRegistry,
    CodOrderDispatchReader,
    ProductParcelFactsReader,
    ParcelRepository,
    RegisteredReturnedGoods,
  ],
};

const RUNNER: Provider = {
  provide: RunDispatchService,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    settlement: ParcelSettlement,
    handover: CarrierHandover,
    accounts: CarrierAccountRepository,
    parcels: ParcelRepository,
    queue: DispatchQueue,
  ) =>
    new RunDispatchService({
      settlement,
      handover,
      accounts,
      parcels,
      queue,
      signals: carrierSignals,
      now,
      random: Math.random,
    }),
  inject: [ParcelSettlement, CarrierHandover, CarrierAccountRepository, ParcelRepository, DispatchQueue],
};

const OVERDUE: Provider = {
  provide: OverdueDispatches,
  useFactory: (due: DispatchScan, scopes: CarrierWorkerScopes, runner: RunDispatchService) =>
    new OverdueDispatches({ due, scopes, runner, signals: carrierSignals, now }),
  inject: [DispatchScan, CarrierWorkerScopes, RunDispatchService],
};

const LOOKUP_TURNS: Provider = {
  provide: LookupTurns,
  useFactory: (
    transactions: TenantScopedTransactions,
    parcels: ParcelRepository,
    unconfirmed: UnconfirmedParcelRepository,
    accounts: CarrierAccountRepository,
  ) => new LookupTurns({ transactions, parcels, unconfirmed, accounts, now }),
  inject: [TenantScopedTransactions, ParcelRepository, UnconfirmedParcelRepository, CarrierAccountRepository],
};

const TAKEOVER: Provider = {
  provide: ParcelTakeoverService,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    unconfirmed: UnconfirmedParcelRepository,
    parcels: ParcelRepository,
    due: DispatchScan,
    scopes: CarrierWorkerScopes,
    accounts: CarrierAccountRepository,
    calls: CarrierCalls,
    orders: CodOrderDispatchReader,
    doubts: DoubtSettlement,
    version: SentVersion,
    turns: LookupTurns,
  ) =>
    new ParcelTakeoverService({
      unconfirmed,
      parcels,
      due,
      scopes,
      accounts,
      calls,
      orders,
      doubts,
      version,
      turns,
      signals: carrierSignals,
      now,
    }),
  inject: [
    UnconfirmedParcelRepository,
    ParcelRepository,
    DispatchScan,
    CarrierWorkerScopes,
    CarrierAccountRepository,
    CarrierCalls,
    CodOrderDispatchReader,
    DoubtSettlement,
    SentVersion,
    LookupTurns,
  ],
};

/** The worker side of a dispatch: one job per parcel over the guarded carrier call (B1, B2). */
export const DISPATCH_WORKER_PROVIDERS: Provider[] = [
  CarrierWorkerScopes,
  DispatchQueue,
  DispatchScan,
  { provide: DISPATCH_BACKLOG_SOURCE, useExisting: DispatchScan },
  OrderOpsFulfilments,
  OutboxDispatchAnnouncer,
  SETTLEMENT,
  { provide: RegisteredReturnedGoods, useFactory: () => new RegisteredReturnedGoods() },
  { provide: RETURNED_GOODS_REGISTRAR, useExisting: RegisteredReturnedGoods },
  HANDOVER,
  RUNNER,
  OVERDUE,
  UnconfirmedParcelRepository,
  LOOKUP_TURNS,
  TAKEOVER,
  DispatchRegistration,
];
