import { TenantEntity } from '@cod/plugin-tenancy';
import type { StudyInputs } from '@cod/shared';
import { Check, Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('cod_simulation')
@Check('CHK_cod_simulation_business_wide', '"storeId" IS NULL')
export class SimulationEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  name!: string;

  @Column({ type: 'jsonb' })
  inputs!: StudyInputs;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz' })
  updatedAt!: Date;
}
