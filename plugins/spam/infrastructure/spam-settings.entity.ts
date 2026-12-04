import { TenantEntity } from '@cod/plugin-tenancy';
import type { SpamLevel } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

/**
 * The `spam_settings` row (D4505): one per store, the protection level and the daily summary's local time and
 * timezone. A store without a row reads the defaults. `lastSummaryOn` is the store-local day the summary last went.
 */
@Entity('spam_settings')
@Check('CHK_spam_settings_store', '"storeId" IS NOT NULL')
@Index(['businessId', 'storeId'], { unique: true })
export class SpamSettingsEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  level!: SpamLevel;

  @Column({ type: 'boolean' })
  summaryEnabled!: boolean;

  /** Store-local `HH:mm`. */
  @Column({ type: 'text' })
  summaryTime!: string;

  /** IANA zone, e.g. `Africa/Algiers`. */
  @Column({ type: 'text' })
  timezone!: string;

  /** `YYYY-MM-DD` in the store's zone; TypeORM reads a `date` back as text. */
  @Column({ type: 'date', nullable: true })
  lastSummaryOn!: string | null;
}
