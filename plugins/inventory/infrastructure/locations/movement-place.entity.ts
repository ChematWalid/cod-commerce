import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from '../core-id.column';
import { GoodsMoveEntity } from '../goods-move.entity';
import { InventoryLocationEntity } from './inventory-location.entity';

@Entity('movement_place')
@Check('CHK_movement_place_store', '"storeId" IS NOT NULL')
@Check('CHK_movement_place_units', '"units" <> 0')
@Index('movement_place_movement', ['businessId', 'storeId', 'movementId'])
@Index('movement_place_location', ['businessId', 'storeId', 'locationId'])
export class MovementPlaceEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column(CORE_ID_COLUMN)
  movementId!: string;

  @Column({ type: 'bigint' })
  locationId!: string;

  @Column({ type: 'integer' })
  units!: number;

  @ManyToOne(() => GoodsMoveEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'movementId', referencedColumnName: 'movementId' },
  ])
  move?: GoodsMoveEntity;

  @ManyToOne(() => InventoryLocationEntity, { nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'locationId', referencedColumnName: 'id' },
  ])
  location?: InventoryLocationEntity;
}
