import { CodOrderDispatchReader, CodOrderReturnsReader } from '@cod/plugin-order-intake';
import {
  ActionStores,
  administratorIdOf,
  ORDER_DISPATCH,
  ORDER_TIMELINE_WRITER,
  type OrderDispatchPort,
  type OrderTimelineEntry,
  type OrderTimelineWriter,
  SettingsActivityAdapter,
} from '@cod/plugin-order-ops';
import { requestContextOf } from '@cod/plugin-tenancy';
import {
  ACTIVITY_ACTIONS,
  type ArrivedFirst,
  type PermissionKey,
  RETURN_ERROR_CODES,
  type ReturnState,
  type TenantScope,
  toSnowflake,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AdministratorService, ForbiddenError, type RequestContext } from '@vendure/core';
import { EXCHANGE_CONFLICT_CODE } from '../domain/constants';
import { ReturnRefusalError } from '../domain/errors';
import type {
  ChosenFirst,
  ReturnCaller,
  ReturnedOrder,
  ReturnedOrders,
  ReturnJournal,
  StaffMove,
} from '../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../domain/ports/returns-store.port';
import { ReturnsSignals } from './returns.signals';

/** What the activity log says of a member's request, by the state it left the return in. */
const ACTIVITY_SUMMARIES: Readonly<Record<Exclude<ReturnState, 'planned'>, string>> = {
  open: 'Return opened',
  processed: 'Return processed',
  void: 'Return cancelled',
  reversed: 'Return undone',
};

const CHOICE_SUMMARIES: Readonly<Record<ArrivedFirst, string>> = {
  paid: 'Arrived unit counted as the paid one',
  refused: 'Arrived unit counted as the refused one',
};

/** {@link ReturnedOrders} and {@link ReturnJournal} over order-intake's rows and order-ops' reach and history. */
@Injectable()
export class ReturnedOrdersAdapter implements ReturnedOrders<RequestContext>, ReturnJournal {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly stores: ActionStores,
    private readonly reader: CodOrderReturnsReader,
    private readonly places: CodOrderDispatchReader,
    @Inject(ORDER_DISPATCH) private readonly dispatch: Pick<OrderDispatchPort, 'lock'>,
    private readonly administrators: AdministratorService,
    @Inject(ORDER_TIMELINE_WRITER) private readonly timeline: OrderTimelineWriter,
    private readonly activity: SettingsActivityAdapter,
    private readonly signals: ReturnsSignals,
  ) {}

  async run<T>(
    ctx: RequestContext,
    permission: PermissionKey,
    work: (caller: ReturnCaller) => Promise<T>,
    also?: PermissionKey,
  ): Promise<T> {
    const alsoOn = also === undefined ? undefined : (await this.stores.holdings(ctx, [also])).get(also);
    const onBoth = (caller: ReturnCaller): ReturnCaller =>
      alsoOn === undefined ? caller : { ...caller, storeIds: caller.storeIds.filter((id) => alsoOn.has(id)) };
    try {
      return await this.stores.run(ctx, permission, (caller) => work(onBoth(caller)));
    } catch (error: unknown) {
      // No store in reach: the same answer as for an order out of reach (D5305).
      if (error instanceof ForbiddenError) throw new ReturnRefusalError(RETURN_ERROR_CODES.NOT_FOUND);
      throw error;
    }
  }

  async find(
    scope: TenantScope,
    storeIds: readonly string[],
    id: string,
    options?: { readonly lock?: boolean; readonly names?: boolean },
  ): Promise<ReturnedOrder | null> {
    if (options?.lock === true) {
      const [place] = await this.places.placesOf(scope, storeIds, [id]);
      if (place === undefined) return null;
      await this.dispatch.lock(scope, { codOrderId: id, storeId: place.storeId });
    }
    return this.reader.find(scope, storeIds, id, options);
  }

  async storesWith(ctx: RequestContext, permission: PermissionKey): Promise<ReadonlySet<string>> {
    return (await this.stores.holdings(ctx, [permission])).get(permission) ?? new Set();
  }

  isExchange(scope: TenantScope, storeId: string, id: string): Promise<boolean> {
    return this.reader.isExchange(scope, storeId, id);
  }

  actorOf(scope: TenantScope): Promise<number | null> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A member acts through a request');
    return administratorIdOf(this.administrators, ctx);
  }

  async moved(scope: TenantScope, record: ReturnRecord, staff?: StaffMove): Promise<void> {
    const { id, codOrderId, storeId, kind, state, items } = record;
    const units = items.reduce((sum, { quantity }) => sum + quantity, 0);
    await this.timeline.append(scope, {
      codOrderId,
      storeId,
      kind: 'return',
      ...(staff === undefined ? { actorKind: 'system' } : { actorKind: 'staff', actorId: staff.actorId }),
      payload: { returnId: id, returnKind: kind, returnState: state, units, ...staff?.units },
    });
    // Every way a return becomes open writes this row: the one place to count it.
    if (state === 'open') await this.signals.opened(scope, record);
  }

  async conflicted(scope: TenantScope, { id, codOrderId, exchangeOrderId, storeId }: ReturnRecord): Promise<void> {
    if (exchangeOrderId === null) throw new Error(`Return ${id} belongs to no exchange`);
    const row = { storeId, kind: 'exchange', actorKind: 'system' } as const;
    const payload = { returnId: id, code: EXCHANGE_CONFLICT_CODE };
    await this.timeline.append(scope, { ...row, codOrderId, payload: { ...payload, linkedOrderId: exchangeOrderId } });
    await this.timeline.append(scope, {
      ...row,
      codOrderId: exchangeOrderId,
      payload: { ...payload, linkedOrderId: codOrderId },
    });
  }

  async exchanged(scope: TenantScope, original: ReturnedOrder, exchangeOrderId: string): Promise<void> {
    const { id, storeId } = original;
    await this.linked(scope, original, exchangeOrderId, { actorKind: 'staff', actorId: await this.actorOf(scope) });
    await this.activity.recordOrder(scope, {
      action: ACTIVITY_ACTIONS.ORDER_UPDATED,
      summary: 'Order exchanged',
      storeId,
      diff: { codOrderId: toSnowflake(id), from: null, to: null, changedFields: ['exchange'] },
    });
  }

  exchangeFound(scope: TenantScope, original: ReturnedOrder, exchangeOrderId: string): Promise<void> {
    return this.linked(scope, original, exchangeOrderId, { actorKind: 'system' });
  }

  private async linked(
    scope: TenantScope,
    { id, storeId }: ReturnedOrder,
    exchangeOrderId: string,
    by: Pick<OrderTimelineEntry, 'actorKind' | 'actorId'>,
  ): Promise<void> {
    const row = { storeId, kind: 'exchange', ...by } as const;
    await this.timeline.append(scope, { ...row, codOrderId: id, payload: { linkedOrderId: exchangeOrderId } });
    await this.timeline.append(scope, { ...row, codOrderId: exchangeOrderId, payload: { linkedOrderId: id } });
  }

  async chosen(scope: TenantScope, record: ReturnRecord, { variantId, first, actorId }: ChosenFirst): Promise<void> {
    const { id, codOrderId, storeId, kind } = record;
    await this.timeline.append(scope, {
      ...{ codOrderId, storeId, kind: 'return', actorKind: 'staff', actorId },
      payload: { returnId: id, returnKind: kind, returnState: `${first}-first`, variantId },
    });
    await this.logged(scope, record, CHOICE_SUMMARIES[first]);
  }

  asked(scope: TenantScope, record: ReturnRecord): Promise<void> {
    const { id, state } = record;
    if (state === 'planned') throw new Error(`Nobody asked for return ${id} yet`);
    return this.logged(scope, record, ACTIVITY_SUMMARIES[state]);
  }

  private logged(scope: TenantScope, { codOrderId, storeId }: ReturnRecord, summary: string): Promise<void> {
    return this.activity.recordOrder(scope, {
      action: ACTIVITY_ACTIONS.ORDER_UPDATED,
      summary,
      storeId,
      diff: { codOrderId: toSnowflake(codOrderId), from: null, to: null, changedFields: ['return'] },
    });
  }
}
