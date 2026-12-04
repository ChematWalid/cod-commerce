import { RequestTenantScope, type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In, LessThan } from 'typeorm';
import type { IntakeHoldPurgeBatch, IntakeHoldPurgePort } from '../domain/ports/intake-hold-purge.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { IntakeHoldEntity } from './intake-hold.entity';
import { toRequestContext } from './request-context';

/** The expiry purge of `intake_hold` through `TenantRepository` (ADR 0002): every statement names the business. */
@Injectable()
export class IntakeHoldPurgeRepository implements IntakeHoldPurgePort {
  private readonly rows: TenantRepository<IntakeHoldEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.rows = repositories.for(IntakeHoldEntity);
  }

  async deleteExpired(
    ctx: OperationContext,
    businessId: string,
    now: Date,
    limit: number,
  ): Promise<IntakeHoldPurgeBatch> {
    const scope = new RequestTenantScope(toRequestContext(ctx), toBusinessId(businessId));
    // shortcut: no (businessId, expiresAt) index; a business holds few orders in 30 days, add one if it holds thousands.
    const expired = await this.rows.find(scope, {
      select: { id: true },
      where: { expiresAt: LessThan(now) },
      order: { expiresAt: 'ASC', id: 'ASC' },
      take: limit,
    });
    if (expired.length === 0) return { selected: 0, deleted: 0 };
    const deleted = await this.rows.delete(scope, { id: In(expired.map((row) => row.id)), expiresAt: LessThan(now) });
    return { selected: expired.length, deleted };
  }
}
