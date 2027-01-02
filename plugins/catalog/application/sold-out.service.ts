import { CATALOG_MAX_PAGE_SIZE, type SoldOutListQuery, type SoldOutOrdersCommand } from '@cod/shared';
import { type CoreId, parseCoreId } from '../domain/core-id';
import { InvalidCatalogInputError } from '../domain/errors';
import type { OperationContext } from '../domain/ports/operation-context';
import { inLockOrder } from '../domain/product-lock-order';
import { defaultSettingsOf } from '../domain/product-settings';
import { allowsOrdersAfter, type SoldOutOrdersAction } from '../domain/sold-out';
import type { StoreScope } from '../domain/store-scope';
import type { ProductPorts } from './catalog-ports';
import { saveProductSettings } from './product-settings.service';

export interface SoldOutProduct {
  readonly productId: CoreId;
  readonly title: string;
  readonly allowOutOfStockOrders: boolean | null;
}

export interface SoldOutPage {
  readonly items: readonly SoldOutProduct[];
  readonly totalItems: number;
}

export interface SoldOutOrdersOutcome {
  readonly changed: readonly SoldOutProduct[];
  readonly notSoldOut: readonly CoreId[];
}

interface LockedProducts {
  readonly soldOut: readonly CoreId[];
  readonly notSoldOut: readonly CoreId[];
  readonly packs: readonly CoreId[];
}

const parsedIds = (ids: readonly string[]): CoreId[] => ids.flatMap((id) => parseCoreId(id) ?? []);

const soldOutIn = (scope: StoreScope) => ({ soldOut: { scope, is: true } });

export class SoldOutService {
  constructor(private readonly ports: ProductPorts) {}

  async list(ctx: OperationContext, scope: StoreScope, { skip, take }: SoldOutListQuery): Promise<SoldOutPage> {
    const { ids, totalItems } = await this.ports.lookup.listIds(ctx, {
      ...soldOutIn(scope),
      sort: 'id-asc',
      skip,
      take,
    });
    return { items: await this.describe(ctx, scope, ids), totalItems };
  }

  stopOrders(ctx: OperationContext, scope: StoreScope, command: SoldOutOrdersCommand) {
    return this.apply(ctx, scope, command, 'stop');
  }

  resumeOrders(ctx: OperationContext, scope: StoreScope, command: SoldOutOrdersCommand) {
    return this.apply(ctx, scope, command, 'resume');
  }

  private async apply(
    ctx: OperationContext,
    scope: StoreScope,
    { productIds }: SoldOutOrdersCommand,
    action: SoldOutOrdersAction,
  ): Promise<SoldOutOrdersOutcome> {
    if (productIds.length > 0) return this.applyToNamed(ctx, scope, action, parsedIds(productIds));
    const changed: SoldOutProduct[] = [];
    for await (const page of this.allSoldOut(ctx, scope)) {
      const inPage = await this.ports.transaction.run(ctx, scope, async (tx) => {
        const { soldOut } = await this.sortedUnderLock(tx, scope, page);
        return this.change(tx, scope, action, soldOut);
      });
      changed.push(...inPage);
    }
    return { changed, notSoldOut: [] };
  }

  private async *allSoldOut(ctx: OperationContext, scope: StoreScope): AsyncGenerator<readonly CoreId[]> {
    let last: CoreId | undefined;
    do {
      const walk = { ...soldOutIn(scope), after: last, take: CATALOG_MAX_PAGE_SIZE };
      const ids = await this.ports.lookup.listIdsAfter(ctx, walk);
      last = ids.at(-1);
      if (last !== undefined) yield ids;
    } while (last !== undefined);
  }

  private applyToNamed(
    ctx: OperationContext,
    scope: StoreScope,
    action: SoldOutOrdersAction,
    candidates: readonly CoreId[],
  ): Promise<SoldOutOrdersOutcome> {
    return this.ports.transaction.run(ctx, scope, async (tx) => {
      const { soldOut, notSoldOut, packs } = await this.sortedUnderLock(tx, scope, candidates);
      if (packs.length > 0) throw new InvalidCatalogInputError();
      return { changed: await this.change(tx, scope, action, soldOut), notSoldOut };
    });
  }

  private async change(
    ctx: OperationContext,
    scope: StoreScope,
    action: SoldOutOrdersAction,
    productIds: readonly CoreId[],
  ): Promise<readonly SoldOutProduct[]> {
    const allowOutOfStockOrders = allowsOrdersAfter(action);
    const changed: SoldOutProduct[] = [];
    for (const productId of productIds) {
      const record = await this.ports.products.findOne(ctx, productId);
      if (record === undefined) continue;
      const { title, type } = record;
      await saveProductSettings(this.ports, ctx, { scope, productId, type }, { allowOutOfStockOrders });
      await this.ports.events.publish(ctx, scope, productId, 'updated');
      changed.push({ productId, title, allowOutOfStockOrders });
    }
    return changed;
  }

  private async sortedUnderLock(
    ctx: OperationContext,
    scope: StoreScope,
    candidates: readonly CoreId[],
  ): Promise<LockedProducts> {
    const locked: CoreId[] = [];
    for (const id of inLockOrder([...new Set(candidates)])) {
      if (await this.ports.products.lockForUpdate(ctx, id)) locked.push(id);
    }
    const states = await this.ports.saleStates.of(ctx, scope, locked);
    const isPack = (id: CoreId) => states.get(id)?.isPack === true;
    const isSoldOut = (id: CoreId) => states.get(id)?.soldOut === true;
    const products = locked.filter((id) => !isPack(id));
    return {
      soldOut: products.filter(isSoldOut),
      notSoldOut: products.filter((id) => !isSoldOut(id)),
      packs: locked.filter(isPack),
    };
  }

  private async describe(
    ctx: OperationContext,
    scope: StoreScope,
    ids: readonly CoreId[],
  ): Promise<readonly SoldOutProduct[]> {
    const described = await Promise.all(
      ids.map(async (productId) => {
        const [record, settings] = await Promise.all([
          this.ports.products.findOne(ctx, productId),
          this.ports.settings.findByProduct(ctx, scope, productId),
        ]);
        if (record === undefined) return [];
        const { allowOutOfStockOrders } = settings ?? defaultSettingsOf(record.type);
        return [{ productId, title: record.title, allowOutOfStockOrders }];
      }),
    );
    return described.flat();
  }
}
