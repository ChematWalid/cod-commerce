import { CodOrderAssignmentWriter } from '@cod/plugin-order-intake';
import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type {
  MergedOrderLookup,
  NewOrderEvent,
  OrderEventQuery,
  OrderEventRow,
  OrderEventStore,
} from '../domain/ports/order-event-store.port';
import { OrderEventEntity } from './order-event.entity';

const toRow = (entity: OrderEventEntity): OrderEventRow => {
  const { id, storeId, codOrderId, kind, from, to, actorId, actorKind, payload, occurredAt } = entity;
  return { id, storeId: String(storeId), codOrderId, kind, from, to, actorId, actorKind, payload, occurredAt };
};

/** {@link OrderEventStore} on `TenantRepository` (ADR 0002), over the monthly-partitioned `order_event`. */
@Injectable()
export class TypeOrmOrderEventStore implements OrderEventStore, MergedOrderLookup {
  private readonly events: TenantRepository<OrderEventEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
    private readonly assignments: CodOrderAssignmentWriter,
  ) {
    this.events = repositories.for(OrderEventEntity);
  }

  /**
   * Appends the row; a staff row other than an assignment also touches the order (D4413), in the same transaction, so
   * the reclaim clock restarts on any staff action. This is the one writer of `order_event`, so no action is missed.
   */
  async append(scope: TenantScope, event: NewOrderEvent): Promise<void> {
    await this.events.insert(scope, { ...event, id: this.ids.next() });
    if (event.actorKind !== 'staff' || event.kind === 'assignment') return;
    await this.assignments.touch(scope, event.codOrderId, event.actorId, event.occurredAt);
  }

  async listOf(
    scope: TenantScope,
    storeIds: readonly string[],
    codOrderId: string,
    { limit, kind }: OrderEventQuery,
  ): Promise<readonly OrderEventRow[]> {
    if (storeIds.length === 0) return [];
    const rows = await this.events.find(scope, {
      where: { codOrderId, storeId: In([...storeIds]), ...(kind === undefined ? {} : { kind }) },
      order: { occurredAt: 'DESC', id: 'DESC' },
      take: limit,
    });
    return rows.reverse().map(toRow);
  }

  /** On `IDX_order_event_order_time` (business, order): every partition's rows of one order, no time bound. */
  async isMergedAway(scope: TenantScope, codOrderId: string): Promise<boolean> {
    const linked = await tenantQuery(scope, this.events, 'event')
      .andWhere('event.codOrderId = :codOrderId', { codOrderId })
      .andWhere(`event.kind = 'edit'`)
      .andWhere(`event.payload ->> 'mergedInto' IS NOT NULL`)
      .getCount();
    return linked > 0;
  }
}
