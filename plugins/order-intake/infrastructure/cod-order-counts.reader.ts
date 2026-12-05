import { RequestTenantScope, type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { ORDER_COUNT_CAP, ORDER_LIST_TAB_IDS, type OrderListQuery, type OrderListTab, toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { CodOrderListScope } from '../domain/cod-order-list';
import { type CodOrderTabCounts, excludedStatesOf, tabCountsOf, tabStatesOf } from '../domain/cod-order-counts';
import { type CodOrderCaller, codOrderScopeOf } from '../domain/cod-order-reach';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { CodOrderStatus } from '../domain/rows';
import { CodOrderEntity } from './cod-order.entity';
import { OrderCounterEntity } from './order-counter.entity';
import { toRequestContext } from './request-context';
import { TenancyStoreChannels } from './tenancy-store-channels.adapter';

/** What the tab counts are asked for: the caller, and the stores and excluded statuses of the list's query. */
export interface CodOrderCountsRequest {
  readonly caller: CodOrderCaller;
  readonly query: Pick<OrderListQuery, 'storeIds' | 'excludedStatuses'>;
}

type AssignedScope = NonNullable<CodOrderListScope['assigned']>;

const BOUNDED_ALIAS = 'bounded';
const COUNTED_ALIAS = 'counted';

/**
 * The order list's tab counts (D4213) within the caller's reach (D3446): the stores the caller sees whole read
 * `order_counter`, the assigned-only stores a count of the caller's rows bounded at {@link ORDER_COUNT_CAP}.
 */
@Injectable()
export class CodOrderCountsReader {
  private readonly counters: TenantRepository<OrderCounterEntity>;
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly stores: TenancyStoreChannels,
  ) {
    this.counters = repositories.for(OrderCounterEntity);
    this.orders = repositories.for(CodOrderEntity);
  }

  /**
   * Every tab's count, honouring the query's stores and excluded statuses; zero everywhere outside any reach.
   *
   * @throws {@link CodOrderStoreRefusedError} when a named store is not one the caller may list
   */
  async counts(ctx: OperationContext, request: CodOrderCountsRequest): Promise<CodOrderTabCounts> {
    const { caller, query } = request;
    const scope = codOrderScopeOf(caller, await this.stores.storeChannelsOf(ctx, caller.businessId), query.storeIds);
    const excluded = excludedStatesOf(query.excludedStatuses);
    if (scope === undefined) return tabCountsOf([], excluded, {}, ORDER_COUNT_CAP);
    const tenant = new RequestTenantScope(toRequestContext(ctx), toBusinessId(caller.businessId));
    const rows =
      scope.allStoreIds.length === 0
        ? []
        : await this.counters.find(tenant, { where: { storeId: In([...scope.allStoreIds]) } });
    const bounded: Partial<Record<OrderListTab, number>> = {};
    if (scope.assigned !== undefined) {
      for (const tab of ORDER_LIST_TAB_IDS) {
        bounded[tab] = await this.boundedCount(tenant, scope.assigned, tabStatesOf(tab, excluded));
      }
    }
    return tabCountsOf(rows, excluded, bounded, ORDER_COUNT_CAP);
  }

  /** The caller's assigned rows in `states`, read no further than one past the cap (the assignee index serves it). */
  private async boundedCount(
    tenant: RequestTenantScope,
    assigned: AssignedScope,
    states: readonly CodOrderStatus[],
  ): Promise<number> {
    if (states.length === 0) return 0;
    const ids = tenantQuery(tenant, this.orders, BOUNDED_ALIAS)
      .select(`${BOUNDED_ALIAS}.id`)
      .andWhere(`${BOUNDED_ALIAS}.storeId IN (:...boundedStoreIds)`, { boundedStoreIds: [...assigned.storeIds] })
      .andWhere(`${BOUNDED_ALIAS}.assigneeId = :boundedAssigneeId`, { boundedAssigneeId: assigned.administratorId })
      .andWhere(`${BOUNDED_ALIAS}.status IN (:...boundedStates)`, { boundedStates: [...states] })
      .limit(ORDER_COUNT_CAP + 1);
    return tenantQuery(tenant, this.orders, COUNTED_ALIAS)
      .andWhere(`${COUNTED_ALIAS}.id IN (${ids.getQuery()})`, ids.getParameters())
      .getCount();
  }
}
