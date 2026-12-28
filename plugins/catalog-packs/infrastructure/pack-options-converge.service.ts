import type { CatalogPackUpkeep } from '@cod/plugin-catalog';
import { asOperationContext as asTenancyContext, BusinessStoreDirectory } from '@cod/plugin-tenancy';
import type { StoreId } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import type { RecomputePacksService } from '../application/recompute-packs.service';
import { PACK_CONVERGE_PAGE_SIZE } from '../domain/constants';
import { PackNotFoundError } from '../domain/errors';
import { asOperationContext } from '../domain/ports/operation-context';
import type { PackRepositoryPort } from '../domain/ports/pack-repository.port';
import type { StoreScope } from '../domain/store-scope';

export type PackUpkeep = Pick<CatalogPackUpkeep, 'storeContext' | 'withoutOptions' | 'byId'>;

export interface PackOptionsConvergeReport {
  readonly stores: number;
  readonly packs: number;
}

export interface PackOptionsConvergeFailure extends StoreScope {
  readonly packProductId: string | null;
  readonly reason: string;
}

export class PackOptionsConvergeFailedError extends Error {
  constructor(readonly failures: readonly PackOptionsConvergeFailure[]) {
    super(`${String(failures.length)} packs or stores failed to get their pack options`);
    this.name = 'PackOptionsConvergeFailedError';
  }
}

type FillOutcome = 'done' | 'gone';

interface OpenStore {
  readonly scope: StoreScope;
  readonly ctx: RequestContext;
  readonly packProductIds: readonly string[];
}

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : 'unknown error');

/** Gives the packs saved before their options were stored those options, on `migrate`, suspended businesses included. */
export class PackOptionsConvergeService {
  constructor(
    private readonly directory: BusinessStoreDirectory,
    private readonly upkeep: PackUpkeep,
    private readonly packs: Pick<PackRepositoryPort, 'productIdsWithStatus'>,
    private readonly recomputing: RecomputePacksService,
  ) {}

  async convergeAll(ctx: RequestContext): Promise<PackOptionsConvergeReport> {
    const failures: PackOptionsConvergeFailure[] = [];
    let stores = 0;
    let packs = 0;
    for await (const scope of this.activeStores(ctx)) {
      stores += 1;
      try {
        packs += await this.fillStore(await this.open(scope), failures);
      } catch (error: unknown) {
        failures.push({ ...scope, packProductId: null, reason: reasonOf(error) });
      }
    }
    if (failures.length > 0) throw new PackOptionsConvergeFailedError(failures);
    return { stores, packs };
  }

  private async *activeStores(ctx: RequestContext): AsyncGenerator<StoreScope> {
    let after: StoreId | undefined;
    for (;;) {
      const page = await this.directory.activeStoreLinks(asTenancyContext(ctx), after, PACK_CONVERGE_PAGE_SIZE);
      for (const { businessId, storeId } of page) yield { businessId, storeId };
      after = page.at(-1)?.storeId;
      if (after === undefined) return;
    }
  }

  private async open(scope: StoreScope): Promise<OpenStore> {
    const ctx = await this.upkeep.storeContext(scope);
    const onSale = await this.packs.productIdsWithStatus(asOperationContext(ctx), scope, 'ok');
    return { scope, ctx, packProductIds: await this.upkeep.withoutOptions(ctx, scope, onSale) };
  }

  private async fillStore(store: OpenStore, failures: PackOptionsConvergeFailure[]): Promise<number> {
    let done = 0;
    for (const packProductId of store.packProductIds) {
      try {
        if ((await this.fill(store, packProductId)) === 'done') done += 1;
      } catch (error: unknown) {
        failures.push({ ...store.scope, packProductId, reason: reasonOf(error) });
      }
    }
    return done;
  }

  private async fill({ ctx, scope }: OpenStore, packProductId: string): Promise<FillOutcome> {
    try {
      await this.recomputing.recomputePacks(asOperationContext(ctx), scope, [packProductId]);
      return 'done';
    } catch (error: unknown) {
      if (!(error instanceof PackNotFoundError)) throw error;
      if ((await this.upkeep.byId(ctx, scope, packProductId)) !== undefined) throw error;
      return 'gone';
    }
  }
}
