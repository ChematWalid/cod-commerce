import { TenantEntity } from '@cod/plugin-tenancy';
import type { ParcelEnd, ParcelEventSource, TrackingStatus } from '@cod/shared';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';

@Entity('parcel_end')
@Check('CHK_parcel_end_store', '"storeId" IS NOT NULL')
@Check('CHK_parcel_end_end', `"end" IN ('delivered', 'returned', 'lost')`)
@Check('CHK_parcel_end_lost', `"end" <> 'lost' OR ("source" = 'staff' AND "reason" IS NOT NULL)`)
@Check('CHK_parcel_end_source', `"source" IN ('carrier', 'staff')`)
@Index('parcel_end_first', ['businessId', 'parcelId'], { unique: true, where: '"afterCorrectionId" IS NULL' })
@Index('parcel_end_after_correction', ['businessId', 'afterCorrectionId'], {
  unique: true,
  where: '"afterCorrectionId" IS NOT NULL',
})
@Index('parcel_end_scope', ['businessId', 'storeId', 'parcelId', 'id'], { unique: true })
export class ParcelEndEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column({ type: 'bigint' })
  parcelId!: string;

  @Column({ type: 'text' })
  end!: ParcelEnd;

  @Column({ type: 'timestamptz' })
  endedAt!: Date;

  @Column({ type: 'text' })
  source!: ParcelEventSource;

  @Column({ type: 'text', nullable: true })
  rawStatus!: string | null;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'text', nullable: true })
  reason!: string | null;

  @Column({ type: 'text' })
  stageBefore!: TrackingStatus;

  /** The correction that put the parcel back on its way: with it, a parcel has one end nobody corrected at most. */
  @Column({ type: 'bigint', nullable: true })
  afterCorrectionId!: string | null;

  @ManyToOne('parcel_end_correction', { nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'parcelId', referencedColumnName: 'parcelId' },
    { name: 'afterCorrectionId', referencedColumnName: 'id' },
  ])
  afterCorrection?: unknown;

  @ManyToOne('parcel', { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'codOrderId', referencedColumnName: 'codOrderId' },
    { name: 'parcelId', referencedColumnName: 'id' },
  ])
  parcel?: unknown;
}
