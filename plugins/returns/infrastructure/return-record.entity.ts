import { TenantEntity } from '@cod/plugin-tenancy';
import { RETURN_KINDS, RETURN_STATES, type ReturnKind, type ReturnState } from '@cod/shared';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { RETURNS_IN_PROGRESS, RETURNS_WITHOUT_UNITS } from '../domain/constants';
import { oneOf, STORE_REQUIRED_CHECK } from './checks';

/**
 * The `return_record` row (D5300): goods of one order that come back together. An order may have several over time. It
 * references its orders with the whole scope, by table name, so it can never hang off another store's.
 */
@Entity('return_record')
@Check('CHK_return_record_store', STORE_REQUIRED_CHECK)
@Check('CHK_return_record_kind', oneOf('kind', RETURN_KINDS))
@Check('CHK_return_record_state', oneOf('state', RETURN_STATES))
@Check('CHK_return_record_opened', `"openedAt" IS NOT NULL OR "state" IN ('planned', 'void')`)
@Check(
  'CHK_return_record_processed',
  `("processedAt" IS NOT NULL) = ("state" IN ('processed', 'reversed')) AND ("processedAt" IS NULL OR "processedById" IS NOT NULL)`,
)
@Check('CHK_return_record_exchange', `("exchangeOrderId" IS NOT NULL) = ("kind" = 'exchange')`)
@Check('CHK_return_record_exchange_other', '"exchangeOrderId" <> "codOrderId"')
@Check('CHK_return_record_planned', `"state" <> 'planned' OR ("kind" = 'exchange' AND "openedAt" IS NULL)`)
@Check(
  'CHK_return_record_conflict',
  `"conflictAt" IS NULL OR ("state" IN ('void', 'planned', 'open') AND "kind" = 'exchange')`,
)
// Backs the order lock: never two returns of one order in progress (D5301).
@Index('return_record_one_in_progress', ['businessId', 'codOrderId'], {
  unique: true,
  where: `"kind" <> 'refused' AND ${oneOf('state', RETURNS_IN_PROGRESS)}`,
})
@Index('return_record_refused', ['businessId', 'codOrderId'], {
  unique: true,
  where: `"kind" = 'refused' AND "state" = 'open'`,
})
@Index('return_record_live_undelivered', ['businessId', 'codOrderId'], {
  unique: true,
  where: `"kind" = 'undelivered' AND NOT ${oneOf('state', RETURNS_WITHOUT_UNITS)}`,
})
@Index('return_record_live_exchange', ['businessId', 'exchangeOrderId'], {
  unique: true,
  where: `"exchangeOrderId" IS NOT NULL AND "state" <> 'reversed'`,
})
// What the items' and the results' foreign keys reference.
@Index('return_record_scope', ['businessId', 'storeId', 'id'], { unique: true })
@Index('return_record_order_scope', ['businessId', 'storeId', 'codOrderId', 'id'], { unique: true })
@Index('return_record_list', ['businessId', 'state', 'openedAt', 'id'])
@Index('return_record_order', ['businessId', 'codOrderId'])
@Index('return_record_of_exchange', ['businessId', 'exchangeOrderId'])
@Index('return_record_processed_day', ['businessId', 'processedAt'], { where: '"processedAt" IS NOT NULL' })
export class ReturnRecordEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  /** The order whose goods come back: the original, for an exchange. */
  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column({ type: 'text' })
  kind!: ReturnKind;

  @Column({ type: 'text' })
  state!: ReturnState;

  /** The parcel that brings the goods, the exchange's for an exchange; null without one, or before it is known. */
  @Column({ type: 'bigint', nullable: true })
  parcelId!: string | null;

  /** The exchange order the goods are swapped for. */
  @Column({ type: 'bigint', nullable: true })
  exchangeOrderId!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  openedAt!: Date | null;

  /** The administrator who opened it; null when a parcel did. */
  @Column({ type: 'integer', nullable: true })
  openedById!: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  processedAt!: Date | null;

  @Column({ type: 'integer', nullable: true })
  processedById!: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  conflictAt!: Date | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne('cod_order', { onDelete: 'CASCADE', nullable: false })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'codOrderId', referencedColumnName: 'id' },
  ])
  order?: unknown;

  @ManyToOne('cod_order', { onDelete: 'CASCADE', nullable: true })
  @JoinColumn([
    { name: 'businessId', referencedColumnName: 'businessId' },
    { name: 'storeId', referencedColumnName: 'storeId' },
    { name: 'exchangeOrderId', referencedColumnName: 'id' },
  ])
  exchangeOrder?: unknown;
}
