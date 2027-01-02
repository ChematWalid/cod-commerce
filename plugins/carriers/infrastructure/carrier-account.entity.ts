import { TenantEntity } from '@cod/plugin-tenancy';
import { CARRIER_ACCOUNT_STATUSES, type CarrierAccountStatus, type CarrierPriceProblem } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { BUSINESS_WIDE_CHECK, oneOf } from './checks';

const SILENCE_CHECK = `("silentSince" IS NULL) = ("unansweredAt" IS NULL)`;

/**
 * The `carrier_account` row (D5105): one connected carrier of a business, store-less and soft-deleted. It never holds
 * a credential: those are `TenantSecretService` entries under this id (D5104).
 */
@Entity('carrier_account')
@Check('CHK_carrier_account_business', BUSINESS_WIDE_CHECK)
@Check('CHK_carrier_account_status', oneOf('status', CARRIER_ACCOUNT_STATUSES))
@Check('CHK_carrier_account_silence', SILENCE_CHECK)
// Across businesses: a webhook names its account by this key alone.
@Index('carrier_account_webhook_key', ['webhookKey'], { unique: true })
export class CarrierAccountEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  /** The adapter's catalogue key (D5101). */
  @Column({ type: 'text' })
  system!: string;

  @Column({ type: 'text' })
  name!: string;

  @Column({ type: 'text' })
  status!: CarrierAccountStatus;

  @Column({ type: 'boolean' })
  autoValidate!: boolean;

  @Column({ type: 'boolean' })
  writeOpeningNote!: boolean;

  @Column({ type: 'boolean' })
  openingAllowed!: boolean;

  /** Whole kilograms carried before the overweight rate applies. */
  @Column({ type: 'integer', nullable: true })
  overweightAllowanceKg!: number | null;

  /** Whole DZD per extra kilogram. */
  @Column({ type: 'integer', nullable: true })
  overweightRate!: number | null;

  /** Whole kilograms of volumetric weight. */
  @Column({ type: 'integer', nullable: true })
  volumetricAllowance!: number | null;

  /** What the carrier bills for a returned home parcel, whole DZD; null means the business default (D5106). */
  @Column({ type: 'integer', nullable: true })
  returnFeeHome!: number | null;

  /** The same for a desk parcel. */
  @Column({ type: 'integer', nullable: true })
  returnFeeDesk!: number | null;

  /** The connect form's `config` values; never a credential (D5103). */
  @Column({ type: 'jsonb' })
  config!: Readonly<Record<string, string>>;

  /** The member who delivers, for a carrier that is one. */
  @Column({ type: 'bigint', nullable: true })
  assigneeId!: string | null;

  @Column({ type: 'text' })
  webhookKey!: string;

  /** Raised on each credential save, so a call begun with old ones cannot mark the new ones refused (M4). */
  @Column({ type: 'integer', default: 0 })
  credentialsVersion!: number;

  /** The carrier could not say whether the saved credentials work. */
  @Column({ type: 'boolean', default: false })
  credentialsUnchecked!: boolean;

  /** When the price sync looks at the account next; null for never by itself. */
  @Column({ type: 'timestamptz', nullable: true })
  pricesDueAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  pricesSyncedAt!: Date | null;

  /** Why the last sync wrote nothing. */
  @Column({ type: 'text', nullable: true })
  pricesProblem!: CarrierPriceProblem | null;

  @Column({ type: 'timestamptz', nullable: true })
  silentSince!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  unansweredAt!: Date | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz' })
  updatedAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;
}
