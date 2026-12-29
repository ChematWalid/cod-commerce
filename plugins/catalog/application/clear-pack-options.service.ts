import { parseCoreId } from '../domain/core-id';
import { ProductNotFoundError } from '../domain/errors';
import type { OperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import type { ProductPorts } from './catalog-ports';

export class ClearPackOptionsService {
  constructor(private readonly ports: ProductPorts) {}

  async clear(ctx: OperationContext, scope: StoreScope, packProductId: string): Promise<void> {
    const id = parseCoreId(packProductId);
    if (id === undefined) throw new ProductNotFoundError();
    await this.ports.transaction.run(ctx, scope, async (tx) => {
      const { hadOptions } = await this.ports.packOptions.clear(tx, scope, id);
      if (hadOptions) await this.ports.events.publish(tx, scope, id, 'updated');
    });
  }
}
