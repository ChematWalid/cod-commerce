import type { TenantScope } from '@cod/shared';
import type { Collection } from '../../domain/collections/collection';
import { CollectionNotFoundError } from '../../domain/errors';
import { type Page, pageOf, type PageWindow } from '../../domain/page';
import type { CollectionPorts } from './collection-ports';

export class CollectionListService {
  constructor(private readonly ports: CollectionPorts) {}

  async page(scope: TenantScope, { after, limit }: PageWindow): Promise<Page<Collection>> {
    return pageOf(await this.ports.collections.newestFirst(scope, { after, limit: limit + 1 }), limit);
  }

  async one(scope: TenantScope, id: string): Promise<Collection> {
    const collection = await this.ports.collections.find(scope, id);
    if (collection === null) throw new CollectionNotFoundError();
    return collection;
  }
}
