import { TenantEntity } from '@cod/plugin-tenancy';
import type { ParcelEventSource, TrackingStatus } from '@cod/shared';
import { Check, Column, Entity, PrimaryColumn } from 'typeorm';
import type { ParcelEventKind } from '../domain/constants';

/**
 * One row of a parcel's history, partitioned on when we heard it: a carrier's own time may be months old.
 * The migration and `PARCEL_EVENT_SCHEMA` create the table, never `synchronize`.
 */
@Entity({ name: 'parcel_event', synchronize: false })
@Check('CHK_parcel_event_store', '"storeId" IS NOT NULL')
export class ParcelEventEntity extends TenantEntity {
  @PrimaryColumn({ type: 'timestamptz' })
  recordedAt!: Date;

  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  parcelId!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column({ type: 'text' })
  kind!: ParcelEventKind;

  @Column({ type: 'text', nullable: true })
  status!: TrackingStatus | null;

  @Column({ type: 'text', nullable: true })
  rawStatus!: string | null;

  /** When it happened, as the reporter says, never later than `recordedAt`. */
  @Column({ type: 'timestamptz' })
  occurredAt!: Date;

  @Column({ type: 'text' })
  source!: ParcelEventSource;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @Column({ type: 'text', nullable: true })
  driverPhone!: string | null;
}
