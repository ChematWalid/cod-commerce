import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { isSnowflake, type StudyBody, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Study, StudyRequest, StudyStore } from '../application/ports/studies.port';
import { SimulationEntity } from './simulation.entity';

@Injectable()
export class TypeOrmStudyStore implements StudyStore {
  private readonly rows: TenantRepository<SimulationEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.rows = repositories.for(SimulationEntity);
  }

  list(scope: TenantScope): Promise<Study[]> {
    return this.rows.find(scope, { order: { id: 'DESC' } });
  }

  async newest(scope: TenantScope): Promise<Study | null> {
    const [newest] = await this.rows.find(scope, { order: { id: 'DESC' }, take: 1 });
    return newest ?? null;
  }

  async find(scope: TenantScope, id: string): Promise<Study | null> {
    return isSnowflake(id) ? this.rows.findOne(scope, { id }) : null;
  }

  findByKey(scope: TenantScope, idempotencyKey: string): Promise<Study | null> {
    return this.rows.findOne(scope, { idempotencyKey });
  }

  count(scope: TenantScope): Promise<number> {
    return this.rows.count(scope);
  }

  async insert(scope: TenantScope, { name, inputs }: StudyBody, request: StudyRequest): Promise<Study> {
    const now = new Date();
    const row = { id: this.ids.next(), name, inputs, ...request, createdAt: now, updatedAt: now };
    await this.rows.insert(scope, row);
    return row;
  }

  async update(scope: TenantScope, id: string, { name, inputs }: StudyBody): Promise<Study | null> {
    if (!isSnowflake(id)) return null;
    const changed = await this.rows.update(scope, { id }, { name, inputs, updatedAt: new Date() });
    return changed === 0 ? null : this.find(scope, id);
  }

  async delete(scope: TenantScope, id: string): Promise<boolean> {
    return isSnowflake(id) && (await this.rows.delete(scope, { id })) === 1;
  }
}
