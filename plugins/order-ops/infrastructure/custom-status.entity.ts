import { TenantEntity } from '@cod/plugin-tenancy';
import {
  type CodOrderState,
  STATUS_DESCRIPTION_MAX_LENGTH,
  STATUS_NAME_MAX_LENGTH,
  type StatusColor,
} from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import type { CustomStatusKind } from '../domain/ports/custom-status-store.port';
import { BUSINESS_WIDE_CHECK } from './tenant-checks';

/**
 * The `custom_status` row (ADR 0009 §5): a merchant status or label on top of a base state, never a process state.
 * A name is unique per business and kind, so `PATCH /orders/:id {status}` names exactly one.
 */
@Entity('custom_status')
@Check('CHK_custom_status_business', BUSINESS_WIDE_CHECK)
@Index(['businessId', 'kind', 'name'], { unique: true })
export class CustomStatusEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  kind!: CustomStatusKind;

  @Column({ type: 'varchar', length: STATUS_NAME_MAX_LENGTH })
  name!: string;

  @Column({ type: 'varchar', length: STATUS_DESCRIPTION_MAX_LENGTH, default: '' })
  description!: string;

  @Column({ type: 'text' })
  color!: StatusColor;

  @Column({ type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ type: 'text', nullable: true })
  baseState!: CodOrderState | null;
}
