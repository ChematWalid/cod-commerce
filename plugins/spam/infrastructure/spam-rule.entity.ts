import { TenantEntity } from '@cod/plugin-tenancy';
import type { SpamRuleAction } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

/**
 * The `spam_rule` row (D4600): one rule of one store, its draft as `ruleDraftSchema` parsed it, and its place in the
 * store's evaluation order. Positions are renumbered in one transaction, so they carry no unique index (D4610 f).
 */
@Entity('spam_rule')
@Check('CHK_spam_rule_store', '"storeId" IS NOT NULL')
@Index(['businessId', 'storeId', 'position'])
export class SpamRuleEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  name!: string;

  @Column({ type: 'boolean' })
  enabled!: boolean;

  @Column({ type: 'text' })
  action!: SpamRuleAction;

  /** As saved (`SpamRuleCondition[]`); read back through `spamRuleConditionsSchema`, as jsonb holds what was stored. */
  @Column({ type: 'jsonb' })
  conditions!: unknown;

  /** 0 runs first. */
  @Column({ type: 'int' })
  position!: number;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz' })
  updatedAt!: Date;
}
