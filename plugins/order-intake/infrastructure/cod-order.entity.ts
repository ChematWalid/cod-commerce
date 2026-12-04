import { TenantEntity } from '@cod/plugin-tenancy';
import {
  type AcceptRisk,
  type Attribution,
  BUYER_ADDRESS_MAX,
  BUYER_NOTE_MAX,
  type IntakeSignalFlag,
  type OrderChannel,
} from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import type { AppliedOfferRecord, CodOrderStatus } from '../domain/rows';
import { CORE_ID_COLUMN } from './core-id.column';
import { STORE_REQUIRED_CHECK } from './store-required';

/**
 * The `cod_order` row (ADR 0009 §9): the COD read model every merchant list, count and export reads. It is written in
 * the transaction that places or changes the order. Not partitioned (ADR 0016). A quote hash is claimed once per
 * business (D3409), and an order number is unique per business once assigned (ADR 0009 §6). The list keyset index runs
 * ascending; Postgres scans it backwards for `createdAt DESC, id DESC`.
 */
@Entity('cod_order')
@Check('CHK_cod_order_store', STORE_REQUIRED_CHECK)
@Index(['businessId', 'storeId', 'id'], { unique: true })
@Index(['businessId', 'quoteHash'], { unique: true })
@Index(['businessId', 'orderNumber'], { unique: true, where: '"orderNumber" IS NOT NULL' })
@Index(['businessId', 'phoneE164'])
@Index(['businessId', 'storeId', 'status', 'createdAt', 'id'])
export class CodOrderEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Index({ unique: true })
  @Column(CORE_ID_COLUMN)
  orderId!: string;

  @Column({ type: 'text', nullable: true })
  orderNumber!: string | null;

  @Column({ type: 'text' })
  status!: CodOrderStatus;

  @Column({ type: 'boolean', default: false })
  isSpam!: boolean;

  /** `suspicious` when a flag rule matched at intake (D4605); null otherwise. */
  @Column({ type: 'text', nullable: true })
  riskLevel!: AcceptRisk['level'] | null;

  /** `RULE:<ruleId>` per matched flag rule (D4610 g); null whenever `riskLevel` is. */
  @Column({ type: 'text', array: true, nullable: true })
  riskReasons!: string[] | null;

  @Column({ type: 'bigint', nullable: true })
  assigneeId!: string | null;

  @Column({ type: 'text' })
  wilayaCode!: string;

  @Column({ type: 'integer' })
  communeOns!: number;

  @Column({ type: 'text' })
  deliveryType!: string;

  @Column({ type: 'text' })
  phoneE164!: string;

  @Column({ type: 'text' })
  customerName!: string;

  /** The address as typed, bounded like the draft; null when none was given (#352). */
  @Column({ type: 'varchar', length: BUYER_ADDRESS_MAX, nullable: true })
  address!: string | null;

  /** The buyer's note for the delivery, bounded like the draft; null when none was given (#352). */
  @Column({ type: 'varchar', length: BUYER_NOTE_MAX, nullable: true })
  buyerNote!: string | null;

  /** The overweight fee the order form showed, whole DZD; null on orders recorded before it was kept (#352). */
  @Column({ type: 'integer', nullable: true })
  overweightFeeShown!: number | null;

  @Column({ type: 'integer' })
  itemCount!: number;

  @Column({ type: 'integer' })
  total!: number;

  @Column({ type: 'integer' })
  discountTotal!: number;

  @Column({ type: 'boolean' })
  hasDiscount!: boolean;

  @Column({ type: 'bigint', array: true })
  offerIds!: string[];

  @Column({ type: 'text' })
  source!: string;

  @Column({ type: 'text' })
  channel!: OrderChannel;

  @Column({ type: 'jsonb', nullable: true })
  attribution!: Attribution | null;

  @Column({ type: 'uuid', nullable: true })
  deviceId!: string | null;

  @Column({ type: 'integer', nullable: true })
  pageMs!: number | null;

  @Column({ type: 'integer', nullable: true })
  formMs!: number | null;

  @Column({ type: 'text', nullable: true })
  fbp!: string | null;

  @Column({ type: 'text', array: true })
  signals!: IntakeSignalFlag[];

  @Column({ type: 'bigint', nullable: true })
  carrierAccountId!: string | null;

  @Column({ type: 'text', nullable: true })
  trackingStatus!: string | null;

  @Column({ type: 'timestamptz' })
  lastStatusAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  scheduledAt!: Date | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz' })
  statusSince!: Date;

  @Column({ type: 'text' })
  searchText!: string;

  @Column({ type: 'text' })
  quoteHash!: string;

  /** The buyer's orders in the store before this one (D2442), the per-buyer history source with `appliedOffers`. */
  @Column({ type: 'integer' })
  buyerOrdersBefore!: number;

  @Column({ type: 'jsonb' })
  appliedOffers!: AppliedOfferRecord[];
}
