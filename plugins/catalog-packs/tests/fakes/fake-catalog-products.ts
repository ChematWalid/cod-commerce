import type { ComponentProduct } from '../../domain/component-product';
import type { HeldPackOptions } from '../../domain/pack-options';
import type { CatalogProductsPort, PackSaveLock, PackWrite } from '../../domain/ports/catalog-products.port';
import type { OperationContext } from '../../domain/ports/operation-context';
import type { StoreScope } from '../../domain/store-scope';

const keyOf = (scope: StoreScope): string => `${scope.businessId}:${scope.storeId}`;

/** {@link CatalogProductsPort} on a map of products per store; a pack write updates the stored pack product. */
export class FakeCatalogProducts implements CatalogProductsPort {
  private readonly products = new Map<string, Map<string, ComponentProduct>>();
  private readonly options = new Map<string, readonly HeldPackOptions[]>();
  readonly writes: PackWrite[] = [];
  /** How many times catalog would have published `product.changed` for a pack product. */
  changesTold = 0;
  readonly saveLocks: PackSaveLock[] = [];
  /** Runs once the save locks are "granted", standing in for a component write that committed before them. */
  onLockForSave: () => void = () => undefined;
  /** The most reads that were in flight at once: one context runs one query at a time (D2282). */
  maxReadsInFlight = 0;
  private readsInFlight = 0;

  put(scope: StoreScope, ...products: readonly ComponentProduct[]): void {
    const store = this.products.get(keyOf(scope)) ?? new Map<string, ComponentProduct>();
    for (const product of products) store.set(product.id, product);
    this.products.set(keyOf(scope), store);
  }

  remove(scope: StoreScope, productId: string): void {
    this.products.get(keyOf(scope))?.delete(productId);
  }

  get(scope: StoreScope, productId: string): ComponentProduct | undefined {
    return this.products.get(keyOf(scope))?.get(productId);
  }

  putOptions(scope: StoreScope, packProductId: string, options: readonly HeldPackOptions[]): void {
    this.options.set(`${keyOf(scope)}:${packProductId}`, options);
  }

  optionsOf(scope: StoreScope, packProductId: string): readonly HeldPackOptions[] {
    return this.options.get(`${keyOf(scope)}:${packProductId}`) ?? [];
  }

  packOptionsOf(_ctx: OperationContext, scope: StoreScope, packProductId: string): Promise<readonly HeldPackOptions[]> {
    return Promise.resolve(this.optionsOf(scope, packProductId));
  }

  clearPackOptions(_ctx: OperationContext, scope: StoreScope, packProductId: string): Promise<void> {
    if (this.optionsOf(scope, packProductId).length > 0) this.changesTold += 1;
    this.putOptions(scope, packProductId, []);
    return Promise.resolve();
  }

  async byId(_ctx: OperationContext, scope: StoreScope, productId: string): Promise<ComponentProduct | undefined> {
    this.readsInFlight += 1;
    this.maxReadsInFlight = Math.max(this.maxReadsInFlight, this.readsInFlight);
    // A real read answers on a later turn: a caller that starts the next read before awaiting this one overlaps it.
    await new Promise<void>((resolve) => setImmediate(resolve));
    this.readsInFlight -= 1;
    return this.get(scope, productId);
  }

  lockForSave(_ctx: OperationContext, _scope: StoreScope, lock: PackSaveLock): Promise<void> {
    this.saveLocks.push(lock);
    this.onLockForSave();
    return Promise.resolve();
  }

  writePackValues(_ctx: OperationContext, scope: StoreScope, values: PackWrite): Promise<void> {
    this.writes.push(values);
    this.changesTold += 1;
    const product = this.get(scope, values.productId);
    if (product === undefined) return Promise.resolve();
    const written = { ...product, ...writtenShape(product, values) };
    this.put(scope, written);
    this.putOptions(scope, product.id, heldBy(written, values));
    return Promise.resolve();
  }
}

/** The price, weight and matrix catalog stores for a pack write (`WritePackValuesService`'s outcome). */
function writtenShape(product: ComponentProduct, values: PackWrite): Partial<ComponentProduct> {
  const { sharedOption } = values;
  if (sharedOption === null) {
    return {
      price: values.price,
      weight: values.weight,
      optionGroups: [],
      variants: [{ id: product.variants[0]?.id ?? `${product.id}01`, price: values.price, optionValues: [] }],
    };
  }
  return {
    price: values.price,
    weight: values.weight,
    optionGroups: [{ name: sharedOption.name, values: sharedOption.values.map((entry) => entry.value) }],
    variants: sharedOption.values.map((entry, index) => ({
      id: `${product.id}${String(index + 1).padStart(2, '0')}`,
      price: entry.price,
      optionValues: [entry.value],
    })),
  };
}

const heldBy = (product: ComponentProduct, { options }: PackWrite): HeldPackOptions[] =>
  options.flatMap(({ packValue, positions }) =>
    product.variants
      .filter((variant) => (variant.optionValues[0] ?? null) === packValue)
      .map((variant) => ({ packVariantId: variant.id, positions })),
  );
