const SELLABLE = 'level."stockOnHand" - level."stockAllocated"';
const HOLDS_UNITS = '(level."stockOnHand" <> 0 OR item."damagedQty" > 0)';

export const IS_REMOVED = 'variant."deletedAt" IS NOT NULL';
export const HAS_OTHER_OPTIONS = `EXISTS (SELECT 1 FROM product_variant other
  WHERE other."productId" = variant."productId" AND other.id <> variant.id AND other."deletedAt" IS NULL)`;
export const ON_SALE = 'variant."deletedAt" IS NULL';
export const STOCK_LEVEL = 'level."productVariantId" = item."variantId"';
export const COUNTED_VARIANT = `variant.id = item."variantId" AND variant."trackInventory" = 'TRUE'
      AND (${ON_SALE} OR ${HOLDS_UNITS})`;
export const IS_OUT = `${ON_SALE} AND ${SELLABLE} <= 0`;
export const IS_LOW = `${ON_SALE} AND item."lowQuantity" IS NOT NULL AND ${SELLABLE} <= item."lowQuantity"`;
export const IS_DAMAGED = 'item."damagedQty" > 0';
