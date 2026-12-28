import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { GetPackService } from '../application/get-pack.service';
import { asOperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';

/** The products a store's pack is made of, each once, in its own order; none for a pack that has no content yet. */
@Injectable()
export class PackContentsReader {
  constructor(private readonly packs: GetPackService) {}

  async productIdsIn(ctx: RequestContext, scope: StoreScope, packProductId: string): Promise<readonly string[]> {
    const view = await this.packs.get(asOperationContext(ctx), scope, packProductId);
    const lines = view?.pack.components ?? [];
    return [...new Set(lines.map((line) => line.productId))];
  }
}
