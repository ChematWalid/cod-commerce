import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CarrierCollectionEntity } from './carrier-collection.entity';

@Entity('carrier_collection_order')
@Check('CHK_carrier_collection_order_store', '"storeId" IS NOT NULL')
@Check('CHK_carrier_collection_order_amount', '"amount" > 0')
@Index('carrier_collection_order_scope', ['businessId', 'id'], { unique: true })
@Index('carrier_collection_order_of', ['businessId', 'collectionId'])
@Index('carrier_collection_order_standing', ['businessId', 'codOrderId'], {
  unique: true,
  where: '"undoneAt" IS NULL AND "releasedAt" IS NULL',
})
export class CarrierCollectionOrderEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  collectionId!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column({ type: 'bigint' })
  endId!: string;

  @Column({ type: 'bigint' })
  amount!: string;

  @Column({ type: 'boolean' })
  isUnpaid!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  undoneAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  releasedAt!: Date | null;

  @ManyToOne(() => CarrierCollectionEntity, { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'collectionId', referencedColumnName: 'id' },
  ])
  collection?: unknown;
}
