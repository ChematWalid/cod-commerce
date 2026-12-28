import { TenantEntity } from '@cod/plugin-tenancy';
import { CORRECTED_PARCEL_ENDS, type CorrectedParcelEnd, type ParcelEventSource } from '@cod/shared';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';

const CORRECTED_TO = CORRECTED_PARCEL_ENDS.map((end) => `'${end}'`).join(', ');

@Entity('parcel_end_correction')
@Check('CHK_parcel_end_correction_store', '"storeId" IS NOT NULL')
@Check('CHK_parcel_end_correction_to', `"to" IN (${CORRECTED_TO})`)
@Check('CHK_parcel_end_correction_source', `"source" IN ('carrier', 'staff')`)
@Index('parcel_end_correction_end', ['businessId', 'endId'], { unique: true })
@Index('parcel_end_correction_scope', ['businessId', 'storeId', 'parcelId', 'id'], { unique: true })
export class ParcelEndCorrectionEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  parcelId!: string;

  @Column({ type: 'bigint' })
  endId!: string;

  @Column({ type: 'text' })
  to!: CorrectedParcelEnd;

  @Column({ type: 'text' })
  source!: ParcelEventSource;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @Column({ type: 'timestamptz' })
  correctedAt!: Date;

  @ManyToOne('parcel_end', { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'parcelId', referencedColumnName: 'parcelId' },
    { name: 'endId', referencedColumnName: 'id' },
  ])
  end?: unknown;
}
