import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('packaging')
@Check('CHK_packaging_store', '"storeId" IS NOT NULL')
@Check('CHK_packaging_price', '"unitPrice" >= 0')
@Check('CHK_packaging_low', '"lowQuantity" >= 0')
@Index('packaging_scope', ['businessId', 'storeId', 'id'], { unique: true })
export class PackagingEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  name!: string;

  @Column({ type: 'integer', nullable: true })
  unitPrice!: number | null;

  @Column({ type: 'integer', nullable: true })
  lowQuantity!: number | null;

  @Column({ type: 'integer', default: 0 })
  availableQty!: number;

  @Column({ type: 'integer', default: 0 })
  damagedQty!: number;

  @Column({ type: 'timestamptz', nullable: true })
  archivedAt!: Date | null;
}
