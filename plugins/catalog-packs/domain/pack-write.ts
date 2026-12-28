import type { ComponentProduct } from './component-product';
import type { PackRecord } from './pack';
import type { PackComputation } from './pack-computation';
import type { HeldPackOptions, PackOptions } from './pack-options';

/** One value of the pack's option and the price of the pack variant carrying it. */
export interface PackOptionPrice {
  readonly value: string;
  readonly price: number;
}

/**
 * What a pack save writes into its product through catalog (D2203): price, weight and variant matrix. `sharedOption`
 * `null` is `per_component` (no option, one default variant at `price`).
 */
export interface PackWrite {
  readonly productId: string;
  readonly price: number;
  readonly weight: number;
  readonly sharedOption: { readonly name: string; readonly values: readonly PackOptionPrice[] } | null;
  readonly options: readonly PackOptions[];
}

export interface StoredPackProduct {
  readonly product: ComponentProduct;
  readonly options: readonly HeldPackOptions[];
}

/** The write that stores `computed` into the product of `pack`; a stale pack offers nothing (D6713). */
export function packWriteOf(pack: Omit<PackRecord, 'id'>, computed: PackComputation): PackWrite {
  const sharedOption =
    pack.packVariantMode === 'shared_option'
      ? {
          name: (pack.packSharedOption ?? '').trim(),
          values: computed.sharedValues.map(({ value, price }) => ({ value, price })),
        }
      : null;
  return {
    productId: pack.productId,
    price: computed.price,
    weight: computed.weightGrams,
    sharedOption,
    options: pack.status === 'stale' ? [] : computed.options,
  };
}

/** True when `product` holds no option and one default variant at `price`. */
function holdsDefault(product: ComponentProduct, price: number): boolean {
  return product.optionGroups.length === 0 && product.variants.length === 1 && product.variants[0]?.price === price;
}

/**
 * True when `product` holds exactly the option and one variant per value at its price. Names and values compare
 * exactly, not by `optionKey`: catalog renames an option to the spelling it is sent, so a respelling is written
 * (D2202 "in the first component's spelling", D2241) and the next compare is equal again.
 */
function holdsShared(product: ComponentProduct, option: NonNullable<PackWrite['sharedOption']>): boolean {
  const [group, ...others] = product.optionGroups;
  if (group === undefined || others.length > 0 || group.name !== option.name) return false;
  if (group.values.join('\n') !== option.values.map((entry) => entry.value).join('\n')) return false;
  const priceOf = new Map(option.values.map((entry) => [entry.value, entry.price]));
  return (
    product.variants.length === option.values.length &&
    product.variants.every((variant) => priceOf.get(variant.optionValues[0] ?? '') === variant.price)
  );
}

const comparableOptions = (options: readonly HeldPackOptions[]): string =>
  options
    .map(({ packVariantId, positions }) =>
      JSON.stringify([packVariantId, positions.map((held) => [held.productId, held.variantId, held.quantity])]),
    )
    .sort()
    .join();

function holdsOptions({ product, options: held }: StoredPackProduct, options: readonly PackOptions[]): boolean {
  const positionsOf = new Map(options.map(({ packValue, positions }) => [packValue, positions]));
  const wanted = product.variants.flatMap((variant) => {
    const positions = positionsOf.get(variant.optionValues[0] ?? null);
    return positions === undefined ? [] : [{ packVariantId: variant.id, positions }];
  });
  return comparableOptions(held) === comparableOptions(wanted);
}

/**
 * True when `product` already stores what `write` would write, so the save skips catalog (D2203). A product without
 * a weight does not hold 0 g: the first write stores the 0 so a save and a read answer the same weight (D2241).
 */
export function isWritten(stored: StoredPackProduct, write: PackWrite): boolean {
  const { product } = stored;
  if (product.price !== write.price || product.weight !== write.weight) return false;
  const holdsVariants =
    write.sharedOption === null ? holdsDefault(product, write.price) : holdsShared(product, write.sharedOption);
  return holdsVariants && holdsOptions(stored, write.options);
}
