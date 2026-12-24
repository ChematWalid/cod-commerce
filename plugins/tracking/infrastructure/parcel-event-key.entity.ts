import { TenantEntity } from '@cod/plugin-tenancy';
import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * The events already applied to a parcel, so a replayed webhook or a second poll changes nothing. Its own table: a
 * unique index on a partitioned one would have to hold the partition key.
 */
@Entity('parcel_event_key')
export class ParcelEventKeyEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  parcelId!: string;

  @PrimaryColumn({ type: 'text' })
  eventKey!: string;

  @Column({ type: 'timestamptz' })
  receivedAt!: Date;
}
