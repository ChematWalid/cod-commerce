import { RequestTenantScope, type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In, LessThan } from 'typeorm';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { VisitorSessionPurgeBatch, VisitorSessionPurgePort } from '../domain/ports/visitor.port';
import { toRequestContext } from './request-context';
import { VisitorSessionEntity } from './visitor-session.entity';

/** The purge of `visitor_session` through `TenantRepository` (ADR 0002): every statement names the business. */
@Injectable()
export class VisitorSessionRepository implements VisitorSessionPurgePort {
  private readonly rows: TenantRepository<VisitorSessionEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.rows = repositories.for(VisitorSessionEntity);
  }

  async deleteSeenBefore(
    ctx: OperationContext,
    businessId: string,
    cutoff: Date,
    limit: number,
  ): Promise<VisitorSessionPurgeBatch> {
    const scope = new RequestTenantScope(toRequestContext(ctx), toBusinessId(businessId));
    // Oldest `(lastSeenAt, id)` first: the `(businessId, lastSeenAt)` index yields that order without a sort.
    const expired = await this.rows.find(scope, {
      select: { id: true },
      where: { lastSeenAt: LessThan(cutoff) },
      order: { lastSeenAt: 'ASC', id: 'ASC' },
      take: limit,
    });
    if (expired.length === 0) return { selected: 0, deleted: 0 };
    // The cutoff again: a flush may have seen a selected device since, and a fresh session is kept.
    const deleted = await this.rows.delete(scope, {
      id: In(expired.map((row) => row.id)),
      lastSeenAt: LessThan(cutoff),
    });
    return { selected: expired.length, deleted };
  }
}
