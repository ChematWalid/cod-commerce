import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { PRODUCT_EVENTS } from '../application/tokens';
import { parseCoreId } from '../domain/core-id';
import { ProductNotFoundError } from '../domain/errors';
import { asOperationContext } from '../domain/ports/operation-context';
import type { ProductEventsPort } from '../domain/ports/product-events.port';
import { matters, movesUnitsOnSale, type StockChange } from '../domain/sold-out';
import type { StoreScope } from '../domain/store-scope';
import { PacksHoldingReader } from './packs-holding.reader';

interface VariantStockChange extends StockChange {
  readonly productId: string;
  readonly variantId: string;
}

/** Sends `product.changed` in the caller's transaction when another plugin changed what a product shows. */
@Injectable()
export class CatalogProductNews {
  constructor(
    @Inject(PRODUCT_EVENTS) private readonly events: ProductEventsPort,
    @Inject(PacksHoldingReader) private readonly packs: Pick<PacksHoldingReader, 'unitsNeededOf'>,
  ) {}

  async productChanged(within: RequestContext, scope: StoreScope, rawId: string): Promise<void> {
    const productId = parseCoreId(rawId);
    if (productId === undefined) throw new ProductNotFoundError();
    await this.events.publish(asOperationContext(within), scope, productId, 'updated');
  }

  async stockChanged(within: RequestContext, scope: StoreScope, changes: readonly VariantStockChange[]): Promise<void> {
    const moved = changes.filter(movesUnitsOnSale);
    if (moved.length === 0) return;
    const unitsNeeded = await this.packs.unitsNeededOf(
      within,
      scope,
      moved.map(({ variantId }) => variantId),
    );
    const told = moved.filter((change) => matters(change, unitsNeeded.get(change.variantId)));
    for (const productId of new Set(told.map((change) => change.productId))) {
      await this.productChanged(within, scope, productId);
    }
  }
}
