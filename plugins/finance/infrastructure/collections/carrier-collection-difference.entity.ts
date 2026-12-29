import { TenantEntity } from '@cod/plugin-tenancy';
import type { CollectionDifferenceCategory } from '@cod/shared';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CarrierCollectionEntity } from './carrier-collection.entity';

@Entity('carrier_collection_difference')
@Check('CHK_carrier_collection_difference_amount', '"amount" <> 0')
@Index('carrier_collection_difference_once', ['businessId', 'collectionId', 'category'], { unique: true })
export class CarrierCollectionDifferenceEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  collectionId!: string;

  @Column({ type: 'text' })
  category!: CollectionDifferenceCategory;

  @Column({ type: 'bigint' })
  amount!: string;

  @ManyToOne(() => CarrierCollectionEntity, { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'collectionId', referencedColumnName: 'id' },
  ])
  collection?: unknown;
}
