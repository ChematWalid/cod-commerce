import {
  DISPLAY_NAME_SEPARATOR,
  MAX_ORDER_PACKED_PRODUCTS,
  type StorefrontProduct,
  storefrontIdSchema,
} from '@cod/shared';
import { toAssetPath } from '../images/asset-path';
import { DISPLAY_IMAGE_PATH_MAX, DISPLAY_NAME_MAX } from './constants';

/**
 * What a cart line shows besides its quantity, copied from the product page when the line is added (D3308): never a
 * price. It lives in the buyer's `localStorage`, so it is untrusted on every read.
 */
export interface LineDisplay {
  readonly productId: string;
  readonly name: string;
  readonly variantLabel: string;
  /** A storage path in the image-loader format (D3209), never a URL. */
  readonly image?: string;
}

export interface PackedDisplay {
  readonly name: string;
  readonly variantLabel: string;
  readonly quantity: number;
}

function isBoundedText(value: unknown, minLength: number): value is string {
  return typeof value === 'string' && value.length >= minLength && value.length <= DISPLAY_NAME_MAX;
}

/** A storage path is kept only when it already is the canonical path `toAssetPath` answers, so no URL gets through. */
function isStoragePath(value: unknown): value is string {
  return typeof value === 'string' && value.length <= DISPLAY_IMAGE_PATH_MAX && toAssetPath(value) === value;
}

/**
 * The display snapshot in `value`, or `undefined` when its shape, an id, a length or the image is not as written by
 * the product page: the line is then kept without it and shows a fallback label. Only the known fields are copied.
 */
export function parseLineDisplay(value: unknown): LineDisplay | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { productId, name, variantLabel, image } = value as Record<string, unknown>;
  if (!storefrontIdSchema.safeParse(productId).success || typeof productId !== 'string') return undefined;
  if (!isBoundedText(name, 1) || !isBoundedText(variantLabel, 0)) return undefined;
  if (image !== undefined && !isStoragePath(image)) return undefined;
  return { productId, name, variantLabel, ...(image !== undefined && { image }) };
}

function isPackedDisplay(value: unknown): value is PackedDisplay {
  if (typeof value !== 'object' || value === null) return false;
  const { name, variantLabel, quantity } = value as Record<string, unknown>;
  return isBoundedText(name, 1) && isBoundedText(variantLabel, 0) && Number.isSafeInteger(quantity);
}

export function parsePackedDisplays(value: unknown): readonly PackedDisplay[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_ORDER_PACKED_PRODUCTS || !value.every(isPackedDisplay))
    return undefined;
  return value.map(({ name, variantLabel, quantity }) => ({ name, variantLabel, quantity }));
}

export function truncated(text: string): string {
  return text.slice(0, DISPLAY_NAME_MAX);
}

/** The variant's option names in the product's group order ("Red", "Red · XL"). */
function variantLabelOf(product: StorefrontProduct, optionCodes: readonly string[]): string {
  const optionNames = new Map(product.optionGroups.flatMap((group) => group.options.map((o) => [o.code, o.name])));
  return optionCodes.flatMap((code) => optionNames.get(code) ?? []).join(DISPLAY_NAME_SEPARATOR);
}

/**
 * The display snapshot of each variant of `product`, by variant id, built on the server for "Add to cart": the
 * variant's own image, else the product's first one.
 */
export function lineDisplaysOf(product: StorefrontProduct): Readonly<Record<string, LineDisplay>> {
  const productImage = product.images[0]?.path;
  const entries = product.variants.map((variant) => {
    const image = variant.imagePath ?? productImage;
    const display: LineDisplay = {
      productId: product.id,
      name: truncated(product.name),
      variantLabel: truncated(variantLabelOf(product, variant.optionCodes)),
      ...(image !== undefined && isStoragePath(image) && { image }),
    };
    return [variant.id, display] as const;
  });
  return Object.fromEntries(entries);
}
