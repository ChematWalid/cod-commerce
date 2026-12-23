import { CodOrderReturnsReader } from '@cod/plugin-order-intake';
import {
  ActionStores,
  administratorIdOf,
  ORDER_TIMELINE_WRITER,
  type OrderTimelineWriter,
  SettingsActivityAdapter,
} from '@cod/plugin-order-ops';
import { requestContextOf } from '@cod/plugin-tenancy';
import { ACTIVITY_ACTIONS, type PermissionKey, type TenantScope, toSnowflake } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import { EXCHANGE_CONFLICT_CODE } from '../domain/constants';
import type { ReturnCaller, ReturnedOrder, ReturnedOrders, ReturnJournal } from '../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../domain/ports/returns-store.port';

/** What a member needs on the order's store, beside `orders.view` (D5323). */
const OPEN_RETURNS: PermissionKey = 'orders.returns.create';

/** {@link ReturnedOrders} and {@link ReturnJournal} over order-intake's rows and order-ops' reach and history. */
@Injectable()
export class ReturnedOrdersAdapter implements ReturnedOrders<RequestContext>, ReturnJournal {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly stores: ActionStores,
    private readonly reader: CodOrderReturnsReader,
    private readonly administrators: AdministratorService,
    @Inject(ORDER_TIMELINE_WRITER) private readonly timeline: OrderTimelineWriter,
    private readonly activity: SettingsActivityAdapter,
  ) {}

  run<T>(ctx: RequestContext, work: (caller: ReturnCaller) => Promise<T>): Promise<T> {
    return this.stores.run(ctx, OPEN_RETURNS, work);
  }

  find(
    scope: TenantScope,
    storeIds: readonly string[],
    id: string,
    options?: { readonly lock?: boolean },
  ): Promise<ReturnedOrder | null> {
    return this.reader.find(scope, storeIds, id, options);
  }

  actorOf(scope: TenantScope): Promise<number | null> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A member acts through a request');
    return administratorIdOf(this.administrators, ctx);
  }

  moved(scope: TenantScope, record: ReturnRecord, staff?: { readonly actorId: number | null }): Promise<void> {
    const { id, codOrderId, storeId, kind, state, items } = record;
    const units = items.reduce((sum, { quantity }) => sum + quantity, 0);
    return this.timeline.append(scope, {
      codOrderId,
      storeId,
      kind: 'return',
      ...(staff === undefined ? { actorKind: 'system' } : { actorKind: 'staff', ...staff }),
      payload: { returnId: id, returnKind: kind, returnState: state, units },
    });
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

  asked(scope: TenantScope, { codOrderId, storeId, state }: ReturnRecord): Promise<void> {
    return this.activity.recordOrder(scope, {
      action: ACTIVITY_ACTIONS.ORDER_UPDATED,
      summary: state === 'void' ? 'Return cancelled' : 'Return opened',
      storeId,
      diff: { codOrderId: toSnowflake(codOrderId), from: null, to: null, changedFields: ['return'] },
    });
  }
}
