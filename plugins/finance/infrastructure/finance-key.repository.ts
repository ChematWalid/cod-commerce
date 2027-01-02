import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { IsNull } from 'typeorm';
import {
  FinanceKeyMissingError,
  FinanceKeyNotOpenError,
  FinanceTransactionRequiredError,
  IdempotencyKeyReusedError,
} from '../domain/errors';
import type { FinanceKeys, KeyClaim } from '../domain/ports/keys.port';
import { FinanceKeyEntity } from './finance-key.entity';

@Injectable()
export class FinanceKeyRepository implements FinanceKeys {
  private readonly keys: TenantRepository<FinanceKeyEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.keys = repositories.for(FinanceKeyEntity);
  }

  async claim(tx: TenantScope, key: string, bodyHash: string | null = null): Promise<KeyClaim> {
    if (!this.keys.inTransaction(tx)) throw new FinanceTransactionRequiredError();
    const id = this.ids.next();
    await this.keys.insertAbsent(tx, [{ id, key, bodyHash, createdAt: new Date() }]);
    const claimed = await this.keys.findOne(tx, { key });
    if (claimed === null) throw new FinanceKeyMissingError();
    if (claimed.bodyHash !== bodyHash) throw new IdempotencyKeyReusedError();
    return { isNew: claimed.id === id, resultId: claimed.resultId };
  }

  async resultOf(tx: TenantScope, key: string): Promise<string | null> {
    return (await this.keys.findOne(tx, { key }))?.resultId ?? null;
  }

  async settle(tx: TenantScope, key: string, resultId: string): Promise<void> {
    const settled = await this.keys.update(tx, { key, resultId: IsNull() }, { resultId });
    if (settled === 0) throw new FinanceKeyNotOpenError();
  }
}
