import { TenantEntity } from '@cod/plugin-tenancy';
import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('finance_key')
@Index('finance_key_once', ['businessId', 'key'], { unique: true })
export class FinanceKeyEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  key!: string;

  @Column({ type: 'text', nullable: true })
  bodyHash!: string | null;

  @Column({ type: 'bigint', nullable: true })
  resultId!: string | null;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
