import { TenantEntity } from '@cod/plugin-tenancy';
import type { MissingKind, SettlementOutcome } from '@cod/shared';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CORE_ID_COLUMN } from './core-id.column';
import { GoodsBackEntity } from './goods-back.entity';
import { InventoryLocationEntity } from './locations/inventory-location.entity';

@Entity('missing_settlement')
@Check('CHK_missing_settlement_store', '"storeId" IS NOT NULL')
@Check('CHK_missing_settlement_from', `"from" IN ('missing', 'written-off')`)
@Check('CHK_missing_settlement_outcome', `"outcome" IN ('restock', 'damaged', 'written-off')`)
@Check('CHK_missing_settlement_moves_on', '"from" <> "outcome"')
@Check('CHK_missing_settlement_quantity', '"quantity" > 0')
@Check('CHK_missing_settlement_place', `("locationId" IS NOT NULL) = ("isCounted" AND "outcome" = 'restock')`)
@Check(
  'CHK_missing_settlement_loss',
  `CASE WHEN "outcome" = 'written-off' THEN "journalledLost" = CASE WHEN "isCounted" THEN "quantity" ELSE 0 END WHEN "from" = 'written-off' THEN "journalledLost" BETWEEN -"quantity" AND 0 ELSE "journalledLost" = 0 END`,
)
@Index('missing_settlement_goods', ['businessId', 'storeId', 'returnId', 'variantId'])
@Index('missing_settlement_location', ['businessId', 'storeId', 'locationId'])
export class MissingSettlementEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  returnId!: string;

  @Column(CORE_ID_COLUMN)
  variantId!: string;

  @Column({ type: 'text' })
  from!: MissingKind;

  @Column({ type: 'text' })
  outcome!: SettlementOutcome;

  @Column({ type: 'integer' })
  quantity!: number;

  @Column({ type: 'boolean' })
  isCounted!: boolean;

  @Column({ type: 'integer' })
  journalledLost!: number;

  @Column({ type: 'bigint', nullable: true })
  locationId!: string | null;

  @Column({ type: 'integer', default: 0 })
  shelfCounts!: number;

  @Column({ type: 'integer', default: 0 })
  damagedCounts!: number;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'timestamptz' })
  settledAt!: Date;

  @ManyToOne(() => GoodsBackEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'returnId', referencedColumnName: 'returnId' },
    { name: 'variantId', referencedColumnName: 'variantId' },
  ])
  goods?: GoodsBackEntity;

  @ManyToOne(() => InventoryLocationEntity, { nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'locationId', referencedColumnName: 'id' },
  ])
  location?: InventoryLocationEntity | null;
}
