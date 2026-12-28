import { asOperationContext as asTenancyContext, BusinessStoreDirectory } from '@cod/plugin-tenancy';
import type { StoreId } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import type { RecomputePacksService } from '../application/recompute-packs.service';
import { PACK_CONVERGE_PAGE_SIZE } from '../domain/constants';
import { asOperationContext } from '../domain/ports/operation-context';
import type { PackRepositoryPort } from '../domain/ports/pack-repository.port';
import type { StoreScope } from '../domain/store-scope';
import type { StoreContexts } from './pack-recompute.consumer';

export interface PackOptionsConvergeReport {
  readonly stores: number;
  readonly packs: number;
}

export interface PackOptionsConvergeFailure extends StoreScope {
  readonly reason: string;
}

export class PackOptionsConvergeFailedError extends Error {
  constructor(readonly failures: readonly PackOptionsConvergeFailure[]) {
    super(`The packs of ${String(failures.length)} stores failed to get their options`);
    this.name = 'PackOptionsConvergeFailedError';
  }
}

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : 'unknown error');

/** Recomputes every pack of every live store on `migrate`, so packs saved before their options were stored get them. */
export class PackOptionsConvergeService {
  constructor(
    private readonly directory: BusinessStoreDirectory,
    private readonly contexts: StoreContexts,
    private readonly packs: Pick<PackRepositoryPort, 'packProductIds'>,
    private readonly recomputing: RecomputePacksService,
  ) {}

  async convergeAll(ctx: RequestContext): Promise<PackOptionsConvergeReport> {
    const failures: PackOptionsConvergeFailure[] = [];
    let stores = 0;
    let packs = 0;
    for await (const scope of this.liveStores(ctx)) {
      stores += 1;
      try {
        packs += await this.convergeStore(scope);
      } catch (error: unknown) {
        failures.push({ ...scope, reason: reasonOf(error) });
      }
    }
    if (failures.length > 0) throw new PackOptionsConvergeFailedError(failures);
    return { stores, packs };
  }

  private async *liveStores(ctx: RequestContext): AsyncGenerator<StoreScope> {
    const tenancyCtx = asTenancyContext(ctx);
    let after: StoreId | undefined;
    for (;;) {
      const page = await this.directory.activeStoreLinks(tenancyCtx, after, PACK_CONVERGE_PAGE_SIZE);
      for (const { businessId, storeId } of page) {
        if (await this.directory.isActiveBusiness(tenancyCtx, businessId)) yield { businessId, storeId };
      }
      after = page.at(-1)?.storeId;
      if (after === undefined) return;
    }
  }

  private async convergeStore(scope: StoreScope): Promise<number> {
    const ctx = asOperationContext(await this.contexts.storeContext(scope));
    const packProductIds = await this.packs.packProductIds(ctx, scope);
    await this.recomputing.recomputePacks(ctx, scope, packProductIds);
    return packProductIds.length;
  }
}
