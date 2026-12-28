import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import type { ProductView } from '../application/product-view';
import type { PackValues } from '../application/write-pack-values.service';
import type { PackVariantOptions } from '../domain/pack-options';
import { parseCoreId } from '../domain/core-id';
import { asOperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import { CatalogCommandReads, CatalogPackEntries } from './catalog-command-use-cases';
import { CatalogUpkeepContexts } from './store-context';

/** For the platform's own upkeep of packs, never on a member's behalf: it also reaches the stores of a suspended business. */
@Injectable()
export class CatalogPackUpkeep {
  constructor(
    private readonly packs: CatalogPackEntries,
    private readonly reads: CatalogCommandReads,
    private readonly contexts: CatalogUpkeepContexts,
  ) {}

  storeContext(scope: StoreScope, within?: RequestContext): Promise<RequestContext> {
    return this.contexts.storeContext(scope, within);
  }

  async withoutOptions(
    ctx: RequestContext,
    scope: StoreScope,
    packProductIds: readonly string[],
  ): Promise<readonly string[]> {
    await this.contexts.assertScope(ctx, scope);
    const filled = await this.packs.options.packsWithOptions(asOperationContext(ctx), scope);
    return packProductIds.filter((id) => !filled.has(id));
  }

  async byId(ctx: RequestContext, scope: StoreScope, productId: string): Promise<ProductView | undefined> {
    await this.contexts.assertScope(ctx, scope);
    return this.reads.reading.byId(asOperationContext(ctx), scope, productId);
  }

  async packOptionsOf(
    ctx: RequestContext,
    scope: StoreScope,
    packProductId: string,
  ): Promise<readonly PackVariantOptions[]> {
    await this.contexts.assertScope(ctx, scope);
    const id = parseCoreId(packProductId);
    return id === undefined ? [] : this.packs.options.ofPack(asOperationContext(ctx), scope, id);
  }

  async writePackValues(ctx: RequestContext, scope: StoreScope, values: PackValues): Promise<void> {
    await this.contexts.assertScope(ctx, scope);
    await this.packs.writing.write(asOperationContext(ctx), scope, values);
  }

  async clearPackOptions(ctx: RequestContext, scope: StoreScope, packProductId: string): Promise<void> {
    await this.contexts.assertScope(ctx, scope);
    await this.packs.clearing.clear(asOperationContext(ctx), scope, packProductId);
  }
}
