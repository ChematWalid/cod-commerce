import type { TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { In, MoreThan, Raw } from 'typeorm';
import { normaliseCode } from '../domain/engine/codes';
import type { OfferUsageCounterPort } from '../domain/ports/offer-usage-counter.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { StoreScope } from '../domain/store-scope';
import { OfferCodeEntity } from './offer-code.entity';
import { OfferEntity } from './offer.entity';
import { requestScope } from './request-scope';
import { inStore } from './store-where';

/** The count is raised and lowered in the row itself, so two orders racing for the last use never both get it. */
const ONE_MORE = () => '"usageCount" + 1';
const ONE_LESS = () => '"usageCount" - 1';
/** A `SELECT … FOR UPDATE`: the row stays locked until the transaction ends. */
const LOCKED = { mode: 'pessimistic_write' } as const;

/** A count still under the row's limit column; no limit means every use counts. */
const underLimit = (limitColumn: string) => Raw((count) => `("${limitColumn}" IS NULL OR ${count} < "${limitColumn}")`);

/**
 * The Postgres adapter of {@link OfferUsageCounterPort}: guarded `UPDATE`s of `offers_offer.usageCount` and
 * `offers_code.usageCount` through `TenantRepository` (ADR 0002), in the transaction `ctx` carries.
 */
export class TypeOrmOfferUsageCounter implements OfferUsageCounterPort {
  private readonly offers: TenantRepository<OfferEntity>;
  private readonly codes: TenantRepository<OfferCodeEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.offers = repositories.for(OfferEntity);
    this.codes = repositories.for(OfferCodeEntity);
  }

  async recordOfferUse(ctx: OperationContext, scope: StoreScope, offerId: string): Promise<boolean> {
    const where = { ...inStore(scope), id: offerId, usageCount: underLimit('totalUsageLimit') };
    return (await this.offers.update(requestScope(ctx, scope), where, { usageCount: ONE_MORE })) > 0;
  }

  async recordCodeUse(ctx: OperationContext, scope: StoreScope, code: string): Promise<boolean> {
    const where = { ...inStore(scope), code: normaliseCode(code), usageCount: underLimit('usageLimit') };
    return (await this.codes.update(requestScope(ctx, scope), where, { usageCount: ONE_MORE })) > 0;
  }

  async releaseOfferUse(ctx: OperationContext, scope: StoreScope, offerId: string): Promise<boolean> {
    const where = { ...inStore(scope), id: offerId, usageCount: MoreThan(0) };
    return (await this.offers.update(requestScope(ctx, scope), where, { usageCount: ONE_LESS })) > 0;
  }

  async releaseCodeUse(ctx: OperationContext, scope: StoreScope, code: string): Promise<boolean> {
    const where = { ...inStore(scope), code: normaliseCode(code), usageCount: MoreThan(0) };
    return (await this.codes.update(requestScope(ctx, scope), where, { usageCount: ONE_LESS })) > 0;
  }

  async missingCodes(ctx: OperationContext, scope: StoreScope, codes: readonly string[]): Promise<string[]> {
    if (codes.length === 0) return [];
    const where = { ...inStore(scope), code: In(codes.map(normaliseCode)) };
    const found = await this.codes.find(requestScope(ctx, scope), { where, select: { code: true } });
    const kept = new Set(found.map((row) => row.code));
    return codes.filter((code) => !kept.has(normaliseCode(code)));
  }

  async lockCounters(ctx: OperationContext, scope: StoreScope, codes: readonly string[]): Promise<void> {
    const tenant = requestScope(ctx, scope);
    // shortcut: every offer of the store, not only those the merge may count; narrow it if stores grow to hundreds.
    await this.offers.find(tenant, { where: inStore(scope), select: { id: true }, order: { id: 'ASC' }, lock: LOCKED });
    // One by one, so the codes lock in the caller's order, not the database collation's.
    for (const code of codes) {
      await this.codes.find(tenant, {
        where: { ...inStore(scope), code: normaliseCode(code) },
        select: { id: true },
        lock: LOCKED,
      });
    }
  }
}
