import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { BUSINESS_WIDE_CHECK } from './business-wide';

/**
 * The `assignment_rule` row (D4406): one exception rule of a business, store-less (its `storeIds` condition names
 * stores), and its place in the business's order. Positions are renumbered in one transaction under the business
 * lock, so they carry no unique index.
 */
@Entity('assignment_rule')
@Check('CHK_assignment_rule_business', BUSINESS_WIDE_CHECK)
@Index('assignment_rule_position', ['businessId', 'position'])
export class AssignmentRuleEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  name!: string;

  @Column({ type: 'boolean' })
  enabled!: boolean;

  /** 0 is tried first. */
  @Column({ type: 'integer' })
  position!: number;

  /** As saved; read back through `assignmentRuleDraftSchema`, as jsonb holds what was stored. */
  @Column({ type: 'jsonb' })
  conditions!: unknown;

  /** Administrator ids (D4408). */
  @Column({ type: 'bigint', array: true })
  targetIds!: string[];

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz' })
  updatedAt!: Date;
}
