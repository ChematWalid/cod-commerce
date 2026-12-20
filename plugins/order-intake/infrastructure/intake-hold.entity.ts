import { TenantEntity } from '@cod/plugin-tenancy';
import type { HeldDevice, HoldReason, IntakeHoldReason, IntakeSignalFlag, PublicOrderAccepted } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import type { HeldDraft } from '../domain/rows';
import { STORE_REQUIRED_CHECK } from './store-required';

/**
 * The `intake_hold` row (D3411): a held intake, with no Vendure order, number or outbox row, kept for the spam review
 * (P4.S5 adopts or migrates it). Its quote hash is a claim like an order's (D3409), so a held token never becomes an
 * order through intake.
 */
@Entity('intake_hold')
@Check('CHK_intake_hold_store', STORE_REQUIRED_CHECK)
@Index(['businessId', 'quoteHash'], { unique: true })
@Index(['businessId', 'deviceId'])
@Index(['businessId', 'expiresAt'])
export class IntakeHoldEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  quoteHash!: string;

  /** The submitting device, for the 60 s replay answer (D3409). */
  @Column({ type: 'uuid' })
  deviceId!: string;

  @Column({ type: 'text', array: true })
  reasons!: IntakeHoldReason[];

  /** The facts behind `reasons` by code, e.g. `{"JUNK_PHONE": {"distinctDigits": 1}}` (D4504); null when none. */
  @Column({ type: 'jsonb', nullable: true })
  reasonParams!: Partial<Record<IntakeHoldReason, HoldReason['params']>> | null;

  /** The device the spam engine weighed (D4516); null for a screening hold. */
  @Column({ type: 'jsonb', nullable: true })
  device!: HeldDevice | null;

  @Column({ type: 'text', array: true })
  signals!: IntakeSignalFlag[];

  @Column({ type: 'jsonb' })
  draft!: HeldDraft;

  /** The held 201 as sent, so a replay returns it unchanged. */
  @Column({ type: 'jsonb' })
  answer!: PublicOrderAccepted;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
