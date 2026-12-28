import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { PRODUCT_EVENTS } from '../application/tokens';
import { parseCoreId } from '../domain/core-id';
import { ProductNotFoundError } from '../domain/errors';
import { asOperationContext } from '../domain/ports/operation-context';
import type { ProductEventsPort } from '../domain/ports/product-events.port';
import type { StoreScope } from '../domain/store-scope';

/** Sends `product.changed` in the caller's transaction when another plugin changed what a product shows. */
@Injectable()
export class CatalogProductNews {
  constructor(@Inject(PRODUCT_EVENTS) private readonly events: ProductEventsPort) {}

  async productChanged(within: RequestContext, scope: StoreScope, rawId: string): Promise<void> {
    const productId = parseCoreId(rawId);
    if (productId === undefined) throw new ProductNotFoundError();
    await this.events.publish(asOperationContext(within), scope, productId, 'updated');
  }
}
