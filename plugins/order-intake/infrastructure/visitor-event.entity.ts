import { TenantEntity } from '@cod/plugin-tenancy';
import type { Attribution } from '@cod/shared';
import { Check, Column, Entity, PrimaryColumn } from 'typeorm';
import type { VisitorKind } from '../domain/visitor';
import { STORE_REQUIRED_CHECK } from './store-required';

/**
 * One buffered page view or beacon (D3417), flushed from the beacon stream. Keyed by its range column and its stream
 * entry id, so a batch written twice inserts nothing the second time.
 */
// A partitioned table (D106): the migration and `VISITOR_EVENT_SCHEMA` create it, never `synchronize`.
@Entity({ name: 'visitor_event', synchronize: false })
@Check('CHK_visitor_event_store', STORE_REQUIRED_CHECK)
export class VisitorEventEntity extends TenantEntity {
  @PrimaryColumn({ type: 'timestamptz' })
  occurredAt!: Date;

  /** The beacon stream's entry id (`<ms>-<seq>`). */
  @PrimaryColumn({ type: 'text' })
  streamId!: string;

  @Column({ type: 'text' })
  kind!: VisitorKind;

  @Column({ type: 'uuid' })
  deviceId!: string;

  @Column({ type: 'text' })
  path!: string;

  @Column({ type: 'text', nullable: true })
  referrer!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  attribution!: Attribution | null;
}
