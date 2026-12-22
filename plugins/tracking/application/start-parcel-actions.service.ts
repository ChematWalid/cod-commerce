import {
  compareLockIds,
  DomainError,
  inOrderLockOrder,
  MOVE_CONFLICT_CODE,
  PARCEL_ACTION_ERROR_CODES,
  type ParcelActionBatch,
  type ParcelActionKind,
  type ParcelActionResult,
  type TenantScope,
  TRACKING_ERROR_CODES as C,
} from '@cod/shared';
import { refusalOf } from '../domain/parcel-action-rules';
import type {
  ActionEnd,
  ActionOutcomes,
  ActionParcel,
  ActionParcels,
  ActionReach,
  ActionRules,
  ParcelCarrier,
  ParcelCarriers,
  QueuedActions,
  ReachedOrders,
  TrackingActionSignals,
  UndispatchedOrders,
} from '../domain/ports/parcel-actions.port';

/** What {@link StartParcelActionsService} works with. */
export interface StartParcelActionsPorts<Ctx> {
  readonly reach: ActionReach<Ctx>;
  readonly parcels: Pick<ActionParcels, 'lock' | 'ofOrders'>;
  readonly carriers: ParcelCarriers;
  readonly orders: Pick<UndispatchedOrders, 'lock' | 'ended'>;
  readonly queued: Pick<QueuedActions, 'start'>;
  readonly rules: ActionRules;
  readonly signals: Pick<TrackingActionSignals, 'settledInline'>;
  readonly now: () => Date;
}

/** One request: what, by whom. */
interface Ask {
  readonly kind: ParcelActionKind;
  readonly requestedById: string | null;
}

/** The orders asked for, each with its live parcel or the code that refuses it. */
interface Sorted {
  readonly eligible: readonly ActionParcel[];
  readonly refused: ReadonlyMap<string, string>;
  readonly carriers: ReadonlyMap<string, ParcelCarrier>;
}

/** What a carrier that is not asked over the network answers. */
const GRANTED: ActionOutcomes = { undispatch: true, validate: true, refresh: [] };

const failed = (id: string, code: string): ParcelActionResult => ({ id, status: 'failed', code });

/**
 * Members asking something of the carriers of up to a hundred orders. An order that cannot be asked for is answered at
 * once and stops no other; the rest wait for the worker (D5214), or settle here when there is no carrier to call.
 */
export class StartParcelActionsService<Ctx> {
  constructor(private readonly ports: StartParcelActionsPorts<Ctx>) {}

  /** @throws a forbidden error when no store holds the action's permission and `orders.view`. */
  async start(ctx: Ctx, kind: ParcelActionKind, ids: readonly string[]): Promise<ParcelActionBatch> {
    const ask = { kind, requestedById: await this.ports.reach.requesterOf(ctx) };
    const { batchId, inline, results } = await this.ports.reach.run(ctx, kind, (reached) =>
      this.queue(reached, ask, ids),
    );
    for (const id of inline) results.set(id, await this.settleInline(ctx, ask, id));
    return { batchId, results: ids.map((id) => results.get(id) ?? failed(id, C.NOT_FOUND)) };
  }

  private async queue(reached: ReachedOrders, { kind, requestedById }: Ask, ids: readonly string[]) {
    const { scope } = reached;
    const { eligible, refused, carriers } = await this.sort(reached, kind, ids);
    const isNetworked = ({ carrierAccountId }: ActionParcel) => carriers.get(carrierAccountId)?.usesNetwork === true;
    const held = await this.lock(scope, kind, { eligible: eligible.filter(isNetworked), refused, carriers });
    const started = await this.ports.queued.start(scope, {
      kind,
      parcelIds: held.eligible.map(({ id }) => id),
      requestedById,
    });
    const results = new Map<string, ParcelActionResult>();
    for (const [id, code] of held.refused) results.set(id, failed(id, code));
    for (const { id, codOrderId } of held.eligible) {
      const isTaken = started.alreadyOpen.includes(id);
      results.set(codOrderId, isTaken ? failed(codOrderId, C.PARCEL_BUSY) : { id: codOrderId, status: 'open' });
    }
    const inline = eligible.filter((parcel) => !isNetworked(parcel)).map(({ codOrderId }) => codOrderId);
    return { batchId: started.batchId, inline, results };
  }

  /** Reads without a lock, so an order that is refused anyway is never locked. */
  private async sort(reached: ReachedOrders, kind: ParcelActionKind, ids: readonly string[]): Promise<Sorted> {
    const { scope } = reached;
    const parcels = await this.ports.parcels.ofOrders(scope, [...(await reached.of(ids))]);
    const live = parcels.filter(({ state }) => state === 'dispatching' || state === 'dispatched');
    const carriers = await this.ports.carriers.of(
      scope,
      live.map(({ carrierAccountId }) => carrierAccountId),
    );
    const byOrder = new Map(live.map((parcel) => [parcel.codOrderId, parcel]));
    const eligible: ActionParcel[] = [];
    const refused = new Map<string, string>();
    for (const id of ids) {
      const parcel = byOrder.get(id);
      const code = refusalOf(kind, parcel, carriers.get(parcel?.carrierAccountId ?? ''));
      if (code !== null) refused.set(id, code);
      else if (parcel !== undefined) eligible.push(parcel);
    }
    return { eligible, refused, carriers };
  }

  /** Every order's row, then every parcel's, each in ascending id; a parcel that moved on meanwhile is refused. */
  private async lock(scope: TenantScope, kind: ParcelActionKind, sorted: Sorted): Promise<Sorted> {
    const refused = new Map(sorted.refused);
    const eligible: ActionParcel[] = [];
    const byOrder = [...sorted.eligible].sort((left, right) => compareLockIds(left.codOrderId, right.codOrderId));
    const byId = [...sorted.eligible].sort((left, right) => compareLockIds(left.id, right.id));
    await inOrderLockOrder({
      orderRows: async () => {
        for (const parcel of byOrder) await this.ports.orders.lock(scope, parcel);
      },
      parcelRows: async () => {
        for (const { id, codOrderId, carrierAccountId } of byId) {
          const parcel = await this.ports.parcels.lock(scope, id);
          const code = await this.lockedRefusal(scope, kind, parcel, sorted.carriers.get(carrierAccountId));
          if (code !== null) refused.set(codOrderId, code);
          else if (parcel !== null) eligible.push(parcel);
        }
      },
    });
    return { eligible, refused, carriers: sorted.carriers };
  }

  private async lockedRefusal(
    scope: TenantScope,
    kind: ParcelActionKind,
    parcel: ActionParcel | null,
    carrier: ParcelCarrier | undefined,
  ): Promise<string | null> {
    const code = refusalOf(kind, parcel, carrier);
    if (code !== null || kind !== 'undispatch' || parcel === null) return code;
    return (await this.ports.orders.ended(scope, parcel)) ? C.PARCEL_FINISHED : null;
  }

  /** One order in a transaction of its own, so one that fails undoes no other and stock locks never pile up. */
  private async settleInline(ctx: Ctx, ask: Ask, id: string): Promise<ParcelActionResult> {
    const { kind } = ask;
    try {
      const end = await this.ports.reach.run(ctx, kind, (reached) => this.settleOne(reached, ask, id));
      this.ports.signals.settledInline({ kind, codOrderId: id, ...end });
      return { id, ...end };
    } catch (error: unknown) {
      const isConflict = error instanceof DomainError && error.code === MOVE_CONFLICT_CODE;
      const code = isConflict ? C.PARCEL_BUSY : PARCEL_ACTION_ERROR_CODES.SETTLE_FAILED;
      const name = error instanceof Error ? error.name : 'unknown';
      this.ports.signals.settledInline({ kind, codOrderId: id, status: 'failed', code, error: name });
      return failed(id, code);
    }
  }

  private async settleOne(reached: ReachedOrders, { kind, requestedById }: Ask, id: string): Promise<ActionEnd> {
    const { scope } = reached;
    const { eligible, refused } = await this.lock(scope, kind, await this.sort(reached, kind, [id]));
    const [parcel] = eligible;
    if (parcel === undefined) return { status: 'failed', code: refused.get(id) ?? C.NOT_FOUND };
    const answer = { parcelId: parcel.id, outcome: GRANTED[kind], requestedById, createdAt: this.ports.now() };
    // `GRANTED` holds the outcome of this very kind.
    return this.ports.rules[kind].settle(scope, answer as never);
  }
}
