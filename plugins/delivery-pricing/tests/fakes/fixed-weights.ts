import type { OperationContext } from '../../domain/ports/operation-context';
import type { ProductVolumes, ProductWeights, ProductWeightsPort } from '../../domain/ports/product-weights.port';
import type { StoreScope } from '../../domain/store-scope';

/**
 * {@link ProductWeightsPort} over fixed maps of product id → grams and → cm³; records the ids of every read. `unreadable`
 * makes every read answer `'unreadable'`, as the catalog does for a context off the store's channel.
 */
export class FixedWeights implements ProductWeightsPort {
  readonly asked: (readonly string[])[] = [];
  unreadable = false;
  readonly volumes = new Map<string, number | null>();
  readonly volumesAsked: (readonly string[])[] = [];
  private readonly weights = new Map<string, number | null>();

  set(productId: string, grams: number | null): void {
    this.weights.set(productId, grams);
  }

  weightsOf(_ctx: OperationContext, _scope: StoreScope, productIds: readonly string[]): Promise<ProductWeights> {
    this.asked.push(productIds);
    if (this.unreadable) return Promise.resolve('unreadable');
    const found = productIds
      .filter((id) => this.weights.has(id))
      .map((id) => [id, this.weights.get(id) ?? null] as const);
    return Promise.resolve(new Map(found));
  }

  volumesOf(_ctx: OperationContext, _scope: StoreScope, productIds: readonly string[]): Promise<ProductVolumes> {
    this.volumesAsked.push(productIds);
    return Promise.resolve(this.unreadable ? 'unreadable' : this.volumes);
  }
}
