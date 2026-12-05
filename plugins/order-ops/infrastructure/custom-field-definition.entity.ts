import { TenantEntity } from '@cod/plugin-tenancy';
import type { CustomFieldKind } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { BUSINESS_WIDE_CHECK } from './tenant-checks';

/** A custom field's label in the dashboard's languages. */
export interface CustomFieldLabel {
  readonly ar: string;
  readonly en: string;
}

/**
 * The `order_custom_field` row: one of a business's custom order fields (D4307). A key is unique per business; the
 * values live on `cod_order.customFieldValues` by key.
 */
@Entity('order_custom_field')
@Check('CHK_order_custom_field_business', BUSINESS_WIDE_CHECK)
@Index(['businessId', 'key'], { unique: true })
export class OrderCustomFieldEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  key!: string;

  @Column({ type: 'jsonb' })
  label!: CustomFieldLabel;

  @Column({ type: 'text' })
  kind!: CustomFieldKind;

  /** The choices of a `choice` field; null for the other kinds. */
  @Column({ type: 'jsonb', nullable: true })
  options!: string[] | null;

  @Column({ type: 'boolean', default: false })
  required!: boolean;

  @Column({ type: 'boolean', default: true })
  active!: boolean;

  @Column({ type: 'integer', default: 0 })
  sortOrder!: number;
}
