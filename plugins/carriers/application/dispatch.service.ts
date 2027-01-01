import type { DispatchPreflightResult, DispatchRequest, DispatchStartResult, Snowflake } from '@cod/shared';
import { isLiveParcel, type ParcelRecord } from '../domain/parcel';
import type { DispatchQueuePort, DispatchSignals, OrderParcels } from '../domain/ports/dispatch-job.port';
import type { DispatchOrigins, LocationSight, ParcelOrigin } from '../domain/ports/dispatch-origins.port';
import type { DispatchActivity, DispatchBatches } from '../domain/ports/dispatch-request.port';
import type { DispatchCaller, DispatchReach } from '../domain/ports/order-carrier.port';
import type { DispatchPlan, DispatchPlanner, PlanOptions } from './dispatch-plan';

/** What {@link DispatchService} works with; every port but the queue joins the reach's transaction. */
export interface DispatchPorts<Ctx> {
  readonly reach: DispatchReach<Ctx>;
  readonly planner: DispatchPlanner;
  readonly parcels: Pick<OrderParcels, 'ofOrders' | 'insertAbsent'>;
  readonly batches: Pick<DispatchBatches, 'newId' | 'insert'>;
  readonly activity: DispatchActivity;
  readonly queue: Pick<DispatchQueuePort, 'add'>;
  readonly signals: Pick<DispatchSignals, 'preflightRefused' | 'notQueued' | 'batch'>;
  /** The administrator behind the request, or null. */
  readonly requesterOf: (ctx: Ctx) => Promise<string | null>;
  readonly origins: Pick<DispatchOrigins, 'remember'>;
  readonly sightOf: (ctx: Ctx) => Promise<LocationSight>;
  readonly answerableStoresOf: (ctx: Ctx) => Promise<ReadonlySet<string>>;
}

/** A batch that is saved, and its parcels whose job is still to be queued. */
interface Started {
  readonly caller: DispatchCaller;
  readonly batchId: string;
  readonly plan: DispatchPlan;
  readonly opened: readonly string[];
}

interface Requester extends Omit<PlanOptions, 'lock'> {
  readonly requestedById: string | null;
}

const originIn =
  ({ origins }: DispatchPlan) =>
  ({ id: parcelId, codOrderId, storeId }: ParcelRecord): readonly ParcelOrigin[] => {
    const originId = origins.get(codOrderId);
    return originId === undefined ? [] : [{ parcelId, codOrderId, storeId, originId }];
  };

/**
 * Starts dispatches (D5109, D5110): it only writes parcels and queues their jobs, so a hundred orders are answered at
 * once. No carrier is asked here, and no credential is read.
 */
export class DispatchService<Ctx> {
  constructor(private readonly ports: DispatchPorts<Ctx>) {}

  /** What {@link start} would refuse now; it writes nothing. */
  async preflight(ctx: Ctx, request: DispatchRequest): Promise<DispatchPreflightResult> {
    const member = await this.memberOf(ctx);
    return this.ports.reach.run(ctx, async (caller) => {
      const { failures } = await this.ports.planner.plan(caller, request, { lock: false, ...member });
      return { preflightFailures: [...failures] };
    });
  }

  /**
   * Opens a parcel for every order of `request` that can go and queues one job for each. An order with a live parcel
   * is listed with that one, whatever account the request names (M11).
   *
   * @throws {CarrierAccountRefusalError} `account-not-found` for an `agentId` the business does not have; nothing is
   * written.
   */
  start(ctx: Ctx, request: DispatchRequest): Promise<DispatchStartResult> {
    return this.ports.signals.batch(() => this.startBatch(ctx, request));
  }

  private async startBatch(ctx: Ctx, request: DispatchRequest): Promise<DispatchStartResult> {
    const requester = { requestedById: await this.ports.requesterOf(ctx), ...(await this.memberOf(ctx)) };
    const started = await this.ports.reach.run(ctx, (caller) => this.open(caller, request, requester));
    const { caller, batchId, plan } = started;
    for (const { reason } of plan.failures) {
      this.ports.signals.preflightRefused({ businessId: caller.scope.businessId, reason });
    }
    await this.enqueue(started);
    return { dispatchBatchId: batchId as Snowflake, preflightFailures: [...plan.failures] };
  }

  private async memberOf(ctx: Ctx): Promise<Omit<PlanOptions, 'lock'>> {
    const sight = await this.ports.sightOf(ctx);
    return { sight, answerableStoreIds: await this.ports.answerableStoresOf(ctx) };
  }

  private async open(
    caller: DispatchCaller,
    request: DispatchRequest,
    { requestedById, ...member }: Requester,
  ): Promise<Started> {
    const { scope } = caller;
    const { batches, parcels, planner, activity, origins } = this.ports;
    const plan = await planner.plan(caller, request, { lock: true, ...member });
    const batchId = batches.newId();
    const rows = plan.parcels.map((parcel) => {
      const id = batches.newId();
      return { reference: id, ...parcel, id, batchId };
    });
    await parcels.insertAbsent(scope, rows);
    // Read back, since another request may have opened an order's parcel first: that one is listed instead.
    const orderIds = rows.map(({ codOrderId }) => codOrderId);
    const live = (await parcels.ofOrders(scope, orderIds)).filter(isLiveParcel);
    const opened = live.filter((parcel) => parcel.batchId === batchId);
    await origins.remember(scope, opened.flatMap(originIn(plan)));
    await batches.insert(scope, {
      id: batchId,
      carrierAccountId: request.agentId ?? null,
      requestedById,
      preflightFailures: plan.failures.map(({ codOrderId, reason, detail }) => ({ codOrderId, reason, detail })),
      // The ones the plan saw stay listed though they ended since: the batch then says how.
      parcelIds: [...plan.live, ...live.map(({ id }) => id)],
    });
    await activity.dispatchAsked(
      scope,
      opened.map(({ codOrderId, storeId }) => ({ id: codOrderId, storeId })),
    );
    return { caller, batchId, plan, opened: opened.map(({ id }) => id) };
  }

  /** The parcels are saved, so a queue that is away costs a minute, not the dispatch: the reconciler finds them. */
  private async enqueue({ caller: { scope }, opened }: Started): Promise<void> {
    const added = await Promise.allSettled(opened.map((parcelId) => this.ports.queue.add(scope, parcelId)));
    const lost = added.filter((result) => result.status === 'rejected');
    const [first] = lost;
    if (first === undefined) return;
    const error = first.reason instanceof Error ? first.reason.name : 'unknown';
    this.ports.signals.notQueued({ businessId: scope.businessId, count: lost.length, error });
  }
}
