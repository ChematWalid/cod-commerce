import { INT_COLUMN_MAX } from '@cod/shared';
import type { ComponentProduct } from './component-product';
import { DRAFT_STATUS } from './constants';
import { InvalidPackInputError } from './errors';
import type { PackComponentLine, PackDefinition } from './pack';
import { type PackOptions, packOptionsOf } from './pack-options';
import { componentsSum, packPrice, type PricedComponent } from './pack-price';
import { packWeight } from './pack-weight';
import { type SharedMatrix, sharedOptionMatrix } from './shared-option';

/** The price of one value of a shared-option pack, and its components' sum before the discount. */
export interface SharedValuePrice {
  readonly value: string;
  readonly price: number;
  readonly originalPrice: number;
}

/**
 * What a pack costs and weighs from its live components (D2202): `price` is the default variant's (the first
 * shared value's in `shared_option` mode), `originalPrice` the components' sum before the discount, and
 * `sharedValues` one entry per common value (empty in `per_component` mode).
 */
export interface PackComputation {
  readonly price: number;
  readonly originalPrice: number;
  readonly weightGrams: number;
  readonly sharedValues: readonly SharedValuePrice[];
  readonly options: readonly PackOptions[];
}

/** The unit price of a line: its pinned variant's, else its product's (D2124 default). */
function unitPriceOf(line: PackComponentLine, product: ComponentProduct): number {
  const pinned = product.variants.find((variant) => variant.id === line.variantId);
  return pinned?.price ?? product.price;
}

function valuePrice(definition: PackDefinition, priced: readonly PricedComponent[], value: string): SharedValuePrice {
  return { value, price: packPrice(definition, priced), originalPrice: componentsSum(priced) };
}

/** One priced value per common value of the shared option, each component priced by its variant of that value. */
function sharedValuesOf(
  definition: PackDefinition,
  products: readonly ComponentProduct[],
  matrix: SharedMatrix,
): SharedValuePrice[] {
  return matrix.values.map((value) => {
    const variantIds = matrix.variantsByValue.get(value) ?? [];
    const priced = products.map((product, index) => ({
      unitPrice: product.variants.find((variant) => variant.id === variantIds[index])?.price ?? product.price,
      quantity: definition.components[index]?.quantity ?? 0,
    }));
    return valuePrice(definition, priced, value);
  });
}

const isStorable = (value: number): boolean => Number.isSafeInteger(value) && value <= INT_COLUMN_MAX;

/** True when every value a pack write stores fits its int column; `originalPrice` is never stored, only exact. */
function fitsColumns(weightGrams: number, head: SharedValuePrice, sharedValues: readonly SharedValuePrice[]): boolean {
  const written = [weightGrams, head.price, ...sharedValues.map((entry) => entry.price)];
  const unwritten = [head.originalPrice, ...sharedValues.map((entry) => entry.originalPrice)];
  return written.every(isStorable) && unwritten.every((value) => Number.isSafeInteger(value));
}

/**
 * Prices and weighs `definition` from its checked component products (same order as its lines).
 *
 * @throws {SharedOptionMissingError} or {NoCommonValueError} in `shared_option` mode (see {@link sharedOptionMatrix}).
 * @throws {InvalidPackInputError} when a stored price or the weight is beyond an int column (D2237, D2241).
 */
export function computePack(definition: PackDefinition, products: readonly ComponentProduct[]): PackComputation {
  const lines = definition.components;
  const priced = products.map((product, index) => ({
    unitPrice: lines[index] === undefined ? product.price : unitPriceOf(lines[index], product),
    quantity: lines[index]?.quantity ?? 0,
  }));
  const weightGrams = packWeight(
    definition,
    products.map((product, index) => ({ weightGrams: product.weight, quantity: lines[index]?.quantity ?? 0 })),
  );
  const sizes =
    definition.packVariantMode === 'shared_option'
      ? sharedOptionMatrix(definition.packSharedOption ?? '', products)
      : null;
  const sharedValues = sizes === null ? [] : sharedValuesOf(definition, products, sizes);
  const head = sharedValues[0] ?? valuePrice(definition, priced, '');
  if (!fitsColumns(weightGrams, head, sharedValues)) throw new InvalidPackInputError();
  return {
    price: head.price,
    originalPrice: head.originalPrice,
    weightGrams,
    sharedValues,
    options: packOptionsOf(definition, sizes),
  };
}

/** True when every component is on sale: a draft component takes the pack out of pricing (stale, D2203). */
export const componentsOnSale = (products: readonly ComponentProduct[]): boolean =>
  products.every((product) => product.status !== DRAFT_STATUS);
