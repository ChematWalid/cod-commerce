import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import type { INestApplication } from '@nestjs/common';
import type { NewParcel } from '../../domain/parcel';
import { ParcelEntity } from '../../infrastructure/parcel.entity';

/** A parcel to plant: `insertParcel` gives it an id. */
export type ParcelDraft = Omit<NewParcel, 'id'>;

/** Plants a `dispatching` parcel no request asked for and answers its id; the database's own checks apply. */
export async function insertParcel(app: INestApplication, scope: TenantScope, draft: ParcelDraft): Promise<string> {
  const id = app.get<SnowflakeIdGeneratorPort>(SNOWFLAKE_ID_GENERATOR).next();
  const now = new Date();
  const row = { ...draft, id, state: 'dispatching', openingAllowed: true, createdAt: now, stateAt: now } as const;
  await app.get(TenantRepositoryFactory).for(ParcelEntity).insert(scope, row);
  return id;
}
