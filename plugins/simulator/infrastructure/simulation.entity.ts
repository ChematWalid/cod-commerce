import { TenantEntity } from '@cod/plugin-tenancy';
import type { StudyInputs } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('cod_simulation')
@Check('CHK_cod_simulation_business_wide', '"storeId" IS NULL')
@Index('UQ_cod_simulation_idempotency_key', ['businessId', 'idempotencyKey'], { unique: true })
export class SimulationEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  name!: string;

  @Column({ type: 'jsonb' })
  inputs!: StudyInputs;

  @Column({ type: 'uuid' })
  idempotencyKey!: string;

  @Column({ type: 'text' })
  bodyHash!: string;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz' })
  updatedAt!: Date;
}
