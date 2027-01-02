import type { ProductPatchCommand, VariantPatchCommand } from '@cod/shared';
import { type CoreId, parseCoreId } from '../domain/core-id';
import { InvalidCatalogInputError, OptionHasStockError, ProductNotFoundError } from '../domain/errors';
import { keepsPackBoundary } from '../domain/pack-boundary';
import type { OperationContext } from '../domain/ports/operation-context';
import { optionSpecsOf, type ProductRecord, type ProductUpdate, type VariantChange } from '../domain/product';
import type { StoreScope } from '../domain/store-scope';
import { type MatrixPlan, planVariantMatrix } from '../domain/variant-matrix';
import type { ProductPorts } from './catalog-ports';
import { optionsInTheWay } from './options-in-the-way';
import { fieldsAfterPatch, slugOf } from './product-fields';
import {
  type CheckedReferences,
  coreIdsOf,
  heldImagesOf,
  ProductReferenceCheck,
  type ReferenceInput,
} from './product-references';
import { type ProductSaveResult, saveLinks, viewOf, warningsOf } from './product-view';

/**
 * The variant edits of a patch, each naming a live variant of `record`; any other id answers not found (D2135). An
 * edit of a variant whose combination the same save removes is dropped: the variant is gone once the save applies.
 */
function variantChangesOf(
  record: ProductRecord,
  plan: MatrixPlan,
  patches: readonly VariantPatchCommand[],
): VariantChange[] {
  const live = new Set<string>(record.variants.map((variant) => variant.id));
  const removed = new Set<string>(plan.remove);
  return patches.flatMap(({ id, featuredAssetId, ...change }) => {
    const variantId = parseCoreId(id);
    if (variantId === undefined || !live.has(variantId)) throw new ProductNotFoundError();
    if (removed.has(variantId)) return [];
    const asset =
      featuredAssetId === undefined || featuredAssetId === null
        ? featuredAssetId
        : coreIdsOf([featuredAssetId], ProductNotFoundError)[0];
    return [{ ...change, id: variantId, ...(asset === undefined ? {} : { featuredAssetId: asset }) }];
  });
}

/** The featured images edited variants name, checked like product images. */
const variantAssetIdsOf = (patch: ProductPatchCommand): string[] =>
  (patch.variants ?? []).flatMap((variant) =>
    typeof variant.featuredAssetId === 'string' ? [variant.featuredAssetId] : [],
  );

/** Every id a patch names, for the reference check. */
const referencesOf = (patch: ProductPatchCommand): ReferenceInput => ({
  ...patch,
  variantAssetIds: variantAssetIdsOf(patch),
  orderManagerIds: patch.settings?.orderManagerIds,
});

/** The update of `record` that `patch` asks for; the matrix is always re-planned so names follow the title. */
function updateOf(
  record: ProductRecord,
  patch: ProductPatchCommand,
  refs: CheckedReferences,
  ports: ProductPorts,
): ProductUpdate {
  const fields = fieldsAfterPatch(record, patch, refs, ports.sanitizer);
  const groups = patch.optionGroups ?? optionSpecsOf(record);
  const plan = planVariantMatrix({
    productName: fields.title,
    baseSku: fields.sku,
    basePrice: fields.price,
    groups,
    existingGroups: record.optionGroups.map((group) => group.name),
    existing: record.variants,
  });
  return {
    fields,
    slug: slugOf(patch.slug),
    matrix: { groups, plan },
    variants: variantChangesOf(record, plan, patch.variants ?? []),
  };
}

/**
 * "Edit a product" of the caller's active store: an absent field stays, `null` clears, edits to variants name live
 * variants of this product only (D2135), and editing options keeps the variants whose combination remains (D2124).
 * No edit crosses the pack boundary or prices a pack (D2227). Links and settings are replaced only when sent; `product.changed` is published once (D2127).
 */
export class UpdateProductService {
  private readonly references: ProductReferenceCheck;

  constructor(private readonly ports: ProductPorts) {
    this.references = new ProductReferenceCheck(ports);
  }

  async update(
    ctx: OperationContext,
    scope: StoreScope,
    rawId: string,
    patch: ProductPatchCommand,
  ): Promise<ProductSaveResult> {
    const id = parseCoreId(rawId);
    if (id === undefined) throw new ProductNotFoundError();
    const references = referencesOf(patch);
    return this.ports.transaction.run(ctx, scope, async (tx) => {
      await this.references.lockNamed(tx, scope, references);
      if (!(await this.ports.products.lockForUpdate(tx, id))) throw new ProductNotFoundError();
      const record = await this.ports.products.findOne(tx, id);
      if (record === undefined) throw new ProductNotFoundError();
      if (!keepsPackBoundary(record.type, patch)) throw new InvalidCatalogInputError();
      const refs = await this.references.check(tx, scope, references, heldImagesOf(record));
      await this.references.shareImages(tx, references);
      const update = updateOf(record, patch, refs, this.ports);
      await this.assertNoStockLeaves(tx, scope, record, update);
      const states = await this.ports.saleStates.of(tx, scope, [id]);
      const saved = await this.save(tx, id, update);
      await saveLinks(this.ports, tx, { scope, productId: id, type: record.type }, { refs, settings: patch.settings });
      if (states.get(id)?.countedFromStock === true) await this.countNew(tx, scope, record, saved);
      await this.ports.events.publish(tx, scope, id, 'updated');
      return { product: await viewOf(this.ports, tx, scope, saved), warnings: warningsOf(saved) };
    });
  }

  private async assertNoStockLeaves(
    ctx: OperationContext,
    scope: StoreScope,
    record: ProductRecord,
    { matrix }: ProductUpdate,
  ): Promise<void> {
    const leaving = record.variants.filter(({ id }) => matrix?.plan.remove.includes(id) === true);
    const inTheWay = await optionsInTheWay(this.ports, ctx, scope, leaving);
    if (inTheWay.length > 0) throw new OptionHasStockError(inTheWay);
  }

  private async countNew(
    ctx: OperationContext,
    scope: StoreScope,
    before: ProductRecord,
    after: ProductRecord,
  ): Promise<void> {
    const known = new Set(before.variants.map(({ id }) => id));
    const added = after.variants.map(({ id }) => id).filter((id) => !known.has(id));
    if (added.length > 0) await this.ports.stock.current()?.countNew(ctx, scope, added);
  }

  private async save(ctx: OperationContext, id: CoreId, update: ProductUpdate): Promise<ProductRecord> {
    const saved = await this.ports.products.update(ctx, id, update);
    if (saved === undefined) throw new ProductNotFoundError();
    return saved;
  }
}
