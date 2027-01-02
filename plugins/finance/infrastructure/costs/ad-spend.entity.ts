import { CORE_ID_COLUMN, TenantEntity } from '@cod/plugin-tenancy';
import type { AdPlatform, WalletCurrency } from '@cod/shared';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';

@Entity('ad_spend')
@Check('CHK_ad_spend_amount', `"amount" <> 0 AND ("amount" > 0 OR "aboutId" IS NOT NULL)`)
@Check('CHK_ad_spend_ad', '"adId" IS NULL OR "productId" IS NOT NULL')
@Check('CHK_ad_spend_product', '"productId" IS NULL OR "storeId" IS NOT NULL')
@Check('CHK_ad_spend_source', `"source" IN ('manual')`)
@Check('CHK_ad_spend_correction', '"aboutId" IS NULL OR "note" IS NOT NULL')
@Index('ad_spend_scope', ['businessId', 'id', 'spentOn', 'currency'], { unique: true })
@Index('ad_spend_about', ['businessId', 'aboutId'], { where: '"aboutId" IS NOT NULL' })
@Index('ad_spend_day', ['businessId', 'spentOn', 'id'])
export class AdSpendEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  platform!: AdPlatform;

  @Column({ type: 'text' })
  currency!: WalletCurrency;

  @Column({ type: 'bigint' })
  amount!: string;

  @Column({ type: 'date' })
  spentOn!: string;

  @Column({ ...CORE_ID_COLUMN, nullable: true })
  productId!: string | null;

  @Column({ type: 'text', nullable: true })
  adId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  walletId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  aboutId!: string | null;

  @Column({ type: 'text' })
  source!: 'manual';

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => AdSpendEntity, { nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'aboutId', referencedColumnName: 'id' },
    { name: 'spentOn', referencedColumnName: 'spentOn' },
    { name: 'currency', referencedColumnName: 'currency' },
  ])
  about?: unknown;
}
