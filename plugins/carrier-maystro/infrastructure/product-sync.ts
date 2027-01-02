import type { CarrierApi, CarrierProducts } from '@cod/plugin-carriers';
import { type CarrierAccountView, type CarrierCall, CarrierRateLimitedError, type ParcelInput } from '@cod/shared';
import { createdProduct, productPage } from '../domain/answers';
import { PRODUCTS_RETRY_SECONDS, REJECTION_DETAILS as D, RUN_MS } from '../domain/constants';
import { type MaystroOrderLine, variantsOf } from '../domain/order-payload';

/** The order lines in the carrier's products, or the detail code of why there are none. */
export type SyncedProducts =
  { readonly ok: true; readonly lines: readonly MaystroOrderLine[] } | { readonly ok: false; readonly detail: string };

/** What {@link ProductSync} works with. */
export interface ProductSyncOptions {
  readonly api: CarrierApi;
  readonly products: CarrierProducts;
  readonly now: () => number;
}

/** The carrier wants a product of its own for each order line: it is made at the first dispatch, then reused. */
export class ProductSync {
  constructor(private readonly options: ProductSyncOptions) {}

  /**
   * The parcel's lines, after making the products the account lacks. Each one is saved at once, so a run that stops
   * half way makes only the others next time. `startedAt` is when the parcel's first step began.
   *
   * @throws {CarrierRateLimitedError} when time runs out: an order sent late could lose its answer.
   */
  async linesOf(
    account: CarrierAccountView,
    { storeId, items }: Pick<ParcelInput, 'storeId' | 'items'>,
    call: CarrierCall,
    startedAt: number,
  ): Promise<SyncedProducts> {
    const { products, now } = this.options;
    const owner = { storeId, accountId: account.accountId };
    const variants = variantsOf(items);
    const known = await products.idsOf(
      owner,
      variants.map(({ variantId }) => variantId),
    );
    if (known === null) return { ok: false, detail: D.productNotMade };
    const isComplete = variants.every(({ variantId }) => known.has(variantId));
    const store = isComplete ? null : await this.storeOf(account, call);
    const lines: MaystroOrderLine[] = [];
    for (const { variantId, label, quantity } of variants) {
      let id = known.get(variantId) ?? null;
      if (id === null) {
        if (store === null) return { ok: false, detail: D.storeUnknown };
        if (now() - startedAt > RUN_MS) throw new CarrierRateLimitedError(PRODUCTS_RETRY_SECONDS);
        const made = await this.make(account, { store, label }, call);
        id = await products.save({ ...owner, loginStamp: account.loginStamp }, variantId, made);
      }
      if (id === null) return { ok: false, detail: D.productNotMade };
      lines.push({ product_id: id, quantity, logistical_description: label });
    }
    return { ok: true, lines };
  }

  /** The store typed in the form, else the one the account's first product is in; null when it has none. */
  private async storeOf(account: CarrierAccountView, call: CarrierCall): Promise<string | null> {
    const typed = account.config['storeId'];
    if (typed !== undefined) return typed;
    const asked = { method: 'GET', path: 'stores/product', schema: productPage, operation: 'create' } as const;
    const { list } = await this.options.api.ask(account, asked, call);
    return list.results[0]?.store ?? null;
  }

  private async make(
    account: CarrierAccountView,
    { store, label }: { store: string; label: string },
    call: CarrierCall,
  ): Promise<string> {
    const body = { store_id: store, logistical_description: label };
    const asked = {
      method: 'POST',
      path: 'stores/product/',
      body,
      schema: createdProduct,
      operation: 'create',
    } as const;
    return (await this.options.api.ask(account, asked, call)).id;
  }
}
