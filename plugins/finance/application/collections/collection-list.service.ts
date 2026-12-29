import type { TenantScope } from '@cod/shared';
import type { Collection } from '../../domain/collections/collection';
import { CollectionNotFoundError } from '../../domain/errors';
import type { CollectionsPage } from '../../domain/ports/collections.port';
import type { CollectionPorts } from './collection-ports';

export class CollectionListService {
  constructor(private readonly ports: CollectionPorts) {}

  page(scope: TenantScope, window: { readonly afterId?: string; readonly limit: number }): Promise<CollectionsPage> {
    return this.ports.collections.newestFirst(scope, window);
  }

  async one(scope: TenantScope, id: string): Promise<Collection> {
    const collection = await this.ports.collections.find(scope, id);
    if (collection === null) throw new CollectionNotFoundError();
    return collection;
  }
}
