import { TenantEntity } from '@cod/plugin-tenancy';
import { STATUS_NAME_MAX_LENGTH, type StatusColor } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { BUSINESS_WIDE_CHECK } from './tenant-checks';

/**
 * The `cancel_reason` row: one of a business's cancel reasons. A name is unique per business, so seeding the suggested
 * reasons twice, even concurrently, cannot add them twice. A reason orders reference is archived, never deleted.
 */
@Entity('cancel_reason')
@Check('CHK_cancel_reason_business', BUSINESS_WIDE_CHECK)
@Index(['businessId', 'name'], { unique: true })
export class CancelReasonEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'varchar', length: STATUS_NAME_MAX_LENGTH })
  name!: string;

  @Column({ type: 'text' })
  color!: StatusColor;

  @Column({ type: 'boolean', default: false })
  askForNote!: boolean;

  @Column({ type: 'boolean', default: false })
  archived!: boolean;

  @Column({ type: 'integer', default: 0 })
  sortOrder!: number;
}
