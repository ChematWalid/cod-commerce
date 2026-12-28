import { ProductParcelFactsReader } from '@cod/plugin-catalog';
import { CodOrderDispatchReader } from '@cod/plugin-order-intake';
import { JobReconciler, PlatformQueues } from '@cod/plugin-platform-jobs';
import { DISPATCH_BACKLOG_SOURCE, toBusinessId } from '@cod/shared';
import { Injectable, type OnModuleInit, type Provider } from '@nestjs/common';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { CarrierCalls } from '../application/carrier-calls';
import { CarrierHandover } from '../application/carrier-handover';
import { RegisteredDispatchOrigins } from '../application/dispatch-origins.registry';
import { RegisteredReturnedGoods, RETURNED_GOODS_REGISTRAR } from '../application/returned-goods-registry';
import { ParcelSettlement } from '../application/parcel-settlement';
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
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    transactions: TenantScopedTransactions,
    parcels: ParcelRepository,
    accounts: CarrierAccountRepository,
    fulfilments: OrderOpsFulfilments,
    announcer: OutboxDispatchAnnouncer,
    origins: RegisteredDispatchOrigins,
  ) => new ParcelSettlement({ transactions, parcels, accounts, fulfilments, announcer, origins, now }),
  inject: [
    TenantScopedTransactions,
    ParcelRepository,
    CarrierAccountRepository,
    OrderOpsFulfilments,
    OutboxDispatchAnnouncer,
    RegisteredDispatchOrigins,
  ],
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

const TAKEOVER: Provider = {
  provide: ParcelTakeoverService,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    parcels: ParcelRepository,
    due: DispatchScan,
    scopes: CarrierWorkerScopes,
    accounts: CarrierAccountRepository,
    calls: CarrierCalls,
    orders: CodOrderDispatchReader,
    products: ProductParcelFactsReader,
    settlement: ParcelSettlement,
    returnedGoods: RegisteredReturnedGoods,
    adapters: CarrierAdapterRegistry,
  ) =>
    new ParcelTakeoverService({
      parcels,
      due,
      scopes,
      accounts,
      calls,
      orders,
      products,
      settlement,
      returnedGoods,
      adapters,
      signals: carrierSignals,
      now,
    }),
  inject: [
    ParcelRepository,
    DispatchScan,
    CarrierWorkerScopes,
    CarrierAccountRepository,
    CarrierCalls,
    CodOrderDispatchReader,
    ProductParcelFactsReader,
    ParcelSettlement,
    RegisteredReturnedGoods,
    CarrierAdapterRegistry,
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
  TAKEOVER,
  DispatchRegistration,
];
