import { TenantEntity } from '@cod/plugin-tenancy';
import type { CodOrderState, OrderActorKind } from '@cod/shared';
import { Check, Column, Entity, PrimaryColumn } from 'typeorm';
import type { OrderEventKind, OrderEventRow } from '../domain/ports/order-event-store.port';
import { STORE_REQUIRED_CHECK } from './tenant-checks';

/** One timeline row of an order (D4103), keyed by its range column and its snowflake id. */
// A partitioned table (D106): the migration and `ORDER_EVENT_SCHEMA` create it, never `synchronize`.
@Entity({ name: 'order_event', synchronize: false })
@Check('CHK_order_event_store', STORE_REQUIRED_CHECK)
export class OrderEventEntity extends TenantEntity {
  @PrimaryColumn({ type: 'timestamptz' })
  occurredAt!: Date;

  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column({ type: 'text' })
  kind!: OrderEventKind;

  @Column({ type: 'text', nullable: true })
  from!: CodOrderState | null;

  @Column({ type: 'text', nullable: true })
  to!: CodOrderState | null;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'text' })
  actorKind!: OrderActorKind;

  @Column({ type: 'jsonb', nullable: true })
  payload!: OrderEventRow['payload'];
}
