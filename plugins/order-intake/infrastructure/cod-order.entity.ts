import { TenantEntity } from '@cod/plugin-tenancy';
import {
  type AcceptRisk,
  type Attribution,
  BUYER_ADDRESS_MAX,
  BUYER_NOTE_MAX,
  type CustomFieldValues,
  type IntakeSignalFlag,
  type OrderActorKind,
  type OrderChannel,
  type PayoutState,
  type ShippingPriceSource,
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
@Check('CHK_cod_order_accepted_total', '"acceptedTotal" BETWEEN 0 AND "total"')
@Check('CHK_cod_order_returned_cash', '"returnedCash" > 0 AND "returnedCash" <= "total"')
@Check('CHK_cod_order_payout_state', `"payoutState" IN ('paid', 'withdrawn')`)
@Index(['businessId', 'storeId', 'id'], { unique: true })
@Index(['businessId', 'quoteHash'], { unique: true, where: '"quoteHash" IS NOT NULL' })
@Index(['businessId', 'orderNumber'], { unique: true, where: '"orderNumber" IS NOT NULL' })
@Index(['businessId', 'phoneE164'])
@Index(['businessId', 'storeId', 'status', 'createdAt', 'id'])
@Index(['businessId', 'cancelReasonId'])
// The order list's indexes (P4.S2, migration `CodOrderListIndexes1796000000004`): one store's and the whole business's
// newest first, a wilaya's, and the pending orders a duplicates-only list self-joins.
@Index('cod_order_list_newest', ['businessId', 'storeId', 'createdAt', 'id'])
@Index('cod_order_list_business_newest', ['businessId', 'createdAt', 'id'])
@Index('cod_order_list_wilaya', ['businessId', 'wilayaCode', 'createdAt'])
@Index('cod_order_pending_twins', ['businessId', 'storeId', 'phoneE164', 'createdAt', 'id'], {
  where: `"status" = 'Pending'`,
})
@Index('cod_order_goods_open', ['businessId', 'storeId', 'id'], {
  where: `"goodsSettledAt" IS NULL AND "lostAt" IS NULL AND "status" NOT IN ('Cancelled', 'Pending', 'Scheduled') AND ("returnedAt" IS NOT NULL OR ("deliveredAt" IS NULL AND "status" <> 'Delivered'))`,
})
@Index('cod_order_held_cash', ['businessId', 'carrierAccountId', 'id'], {
  where: `"payoutState" IS NULL AND ("deliveredAt" IS NOT NULL OR "returnedCash" IS NOT NULL)`,
})
@Index('cod_order_exchanges_of', ['businessId', 'exchangeOfOrderId'], { where: '"exchangeOfOrderId" IS NOT NULL' })
// Operator-class GIN indexes TypeORM cannot declare (`appliedOffers jsonb_path_ops`; `btree_gin` store id, then
// `searchText gin_trgm_ops`): the migration creates them and TypeORM leaves them alone (ADR 0014).
@Index('cod_order_list_applied_offers', { synchronize: false })
@Index('cod_order_list_search', { synchronize: false })
// Each assignee's open orders (P4.S4, D4403): partial, built concurrently by migration 1796200000001.
@Index('cod_order_open_assignee', { synchronize: false })
// The tracking list and its search by tracking number (P5.S2), built concurrently.
@Index('cod_order_tracking_list', { synchronize: false })
@Index('cod_order_tracking_number', { synchronize: false })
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

  /** The signed quote the order claimed (D3409); null on an order a merchant placed, which has no token (D4108). */
  @Column({ type: 'text', nullable: true })
  quoteHash!: string | null;

  /**
   * The buyer's orders in the store before this one (D2442), the per-buyer history source with `appliedOffers`. A
   * dashboard order records the count read under the same buyer lock, like an intake (D4108).
   */
  @Column({ type: 'integer' })
  buyerOrdersBefore!: number;

  /** The offers the quote applied; a dashboard order records those of its server-built quote, `[]` when none. */
  @Column({ type: 'jsonb' })
  appliedOffers!: AppliedOfferRecord[];

  /*
   * Order-ops (P4.S1, D4100): the merchant's custom status, the cancel the order is in (cleared by a restore) and the
   * first confirm. All nullable without a default, so rows recorded before stay as they are.
   */

  @Column({ type: 'bigint', nullable: true })
  customStatusId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  cancelReasonId!: string | null;

  @Column({ type: 'text', nullable: true })
  cancelNote!: string | null;

  /** Who cancelled: an `ORDER_ACTOR_KINDS` value. */
  @Column({ type: 'text', nullable: true })
  cancelSource!: OrderActorKind | null;

  @Column({ type: 'timestamptz', nullable: true })
  confirmedAt!: Date | null;

  /*
   * Order detail (P4.S3, D4303, D4307). The shipping price is never stored: it is `total + discountTotal − Σ item
   * totalPrice`, which holds for every row. A constant default adds the column without rewriting the table.
   */

  /** Where the shipping price came from; null reads as `quote` (every order before P4.S3). */
  @Column({ type: 'text', nullable: true })
  shippingPriceSource!: ShippingPriceSource | null;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  customFieldValues!: CustomFieldValues;

  @Column({ type: 'timestamptz', nullable: true })
  assignedAt!: Date | null;

  /** How many times reclaim took the order back (D4415); a manual assign resets it. */
  @Column({ type: 'integer', default: 0 })
  assignmentHops!: number;

  /** Set when the hops reached the business's `maxHops`: reclaim leaves the order alone. */
  @Column({ type: 'boolean', default: false })
  assignmentFlagged!: boolean;

  /** The last staff action on the order (D4413); the reclaim clock starts at the later of this and `assignedAt`. */
  @Column({ type: 'timestamptz', nullable: true })
  lastTouchedAt!: Date | null;

  /** The administrator of that action; null for a superadmin's. */
  @Column({ type: 'integer', nullable: true })
  lastTouchedById!: number | null;

  @Column({ type: 'text', nullable: true })
  trackingNumber!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  dispatchedAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  rawTrackingStatus!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  trackingStatusSince!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  deliveredAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  returnedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  lostAt!: Date | null;

  @Column({ type: 'bigint', nullable: true })
  endId!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  goodsSettledAt!: Date | null;

  /** When the late scan flagged the current stage; a new stage clears it. */
  @Column({ type: 'timestamptz', nullable: true })
  lateSince!: Date | null;

  /** A custom status of kind `label`. */
  @Column({ type: 'bigint', nullable: true })
  labelStatusId!: string | null;

  @Column({ type: 'text', nullable: true })
  payoutState!: PayoutState | null;

  @Column({ type: 'boolean', default: false })
  hasCourierNotes!: boolean;

  /** On an exchange: the public id of the order it exchanges. */
  @Column({ type: 'bigint', nullable: true })
  exchangeOfOrderId!: string | null;

  /** On an exchanged order: the public id of its latest exchange. */
  @Column({ type: 'bigint', nullable: true })
  exchangeSiblingOrderId!: string | null;

  /** On an exchange: what the buyer paid for the goods they give back, whole DZD, frozen at placement (D5315). */
  @Column({ type: 'integer', nullable: true })
  exchangeCredit!: number | null;

  @Column({ type: 'integer', nullable: true })
  acceptedTotal!: number | null;

  @Column({ type: 'integer', nullable: true })
  returnedCash!: number | null;
}
