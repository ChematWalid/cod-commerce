import {
  RequestTenantScope,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { QuoteClaimConflictError } from '../domain/errors';
import type { IntakeScope } from '../domain/intake';
import type { NewIntakeHold } from '../domain/intake-hold-record';
import type { IntakeHoldStore } from '../domain/ports/intake-hold-store.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { isQuoteClaimConflict } from './claim-conflict';
import { IntakeHoldEntity } from './intake-hold.entity';
import { toRequestContext } from './request-context';

/**
 * {@link IntakeHoldStore} over `intake_hold` through `TenantRepository` (ADR 0002). The caller holds the quote-hash
 * lock and has re-checked the claims (D3409); the unique `(businessId, quoteHash)` index is the last guard, and its
 * violation becomes {@link QuoteClaimConflictError} like an order's.
 */
@Injectable()
export class TypeOrmIntakeHoldStore implements IntakeHoldStore {
  private readonly holds: TenantRepository<IntakeHoldEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.holds = repositories.for(IntakeHoldEntity);
  }

  async insert(ctx: OperationContext, hold: NewIntakeHold): Promise<string> {
    const tenant = new RequestTenantScope(toRequestContext(ctx), toBusinessId(hold.businessId));
    const id = this.ids.next();
    const row = {
      ...hold,
      id,
      reasons: [...hold.reasons],
      signals: [...hold.signals],
      answer: { id, ...hold.answer },
    };
    try {
      await this.holds.insert(tenant, row);
    } catch (error: unknown) {
      if (isQuoteClaimConflict(error)) throw new QuoteClaimConflictError();
      throw error;
    }
    return id;
  }

  async delete(ctx: OperationContext, scope: IntakeScope, holdId: string): Promise<void> {
    const tenant = new RequestTenantScope(toRequestContext(ctx), scope.businessId);
    await this.holds.delete(tenant, { storeId: scope.storeId, id: holdId });
  }
}
