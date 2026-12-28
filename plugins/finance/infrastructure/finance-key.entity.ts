import { TenantEntity } from '@cod/plugin-tenancy';
import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('finance_key')
export class FinanceKeyEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  override businessId!: string;

  @PrimaryColumn({ type: 'text' })
  key!: string;

  @Column({ type: 'bigint' })
  claimId!: string;

  @Column({ type: 'text', nullable: true })
  bodyHash!: string | null;

  @Column({ type: 'bigint', nullable: true })
  resultId!: string | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
