import { TenantEntity } from '@cod/plugin-tenancy';
import type { AssignmentMode } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { BUSINESS_WIDE_CHECK } from './business-wide';

/**
 * The `assignment_settings` row (D4405): one per business, store-less. A business without a row reads the defaults.
 * `turnPointer` is the administrator who got the last in-turn order; only the pick writes it (m9).
 */
@Entity('assignment_settings')
@Check('CHK_assignment_settings_business', BUSINESS_WIDE_CHECK)
// Named: TenantEntity's plain `businessId` index would otherwise take the same generated name (napkin Domain #10).
@Index('assignment_settings_business', ['businessId'], { unique: true })
export class AssignmentSettingsEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  mode!: AssignmentMode;

  /** Working minutes before reclaim takes an order back; null switches reclaim off. */
  @Column({ type: 'integer', nullable: true })
  reclaimMinutes!: number | null;

  @Column({ type: 'integer' })
  maxHops!: number;

  /** As saved (`WorkingHours`); read back through `assignmentSettingsSchema`, as jsonb holds what was stored. */
  @Column({ type: 'jsonb' })
  workingHours!: unknown;

  @Column({ type: 'bigint', nullable: true })
  turnPointer!: string | null;

  @Column({ type: 'timestamptz' })
  updatedAt!: Date;
}
