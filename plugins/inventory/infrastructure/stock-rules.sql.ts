const SELLABLE = 'level."stockOnHand" - level."stockAllocated"';

export const COUNTED_VARIANT = `variant.id = item."variantId" AND variant."trackInventory" = 'TRUE'
      AND variant."deletedAt" IS NULL`;
export const IS_OUT = `${SELLABLE} <= 0`;
export const IS_LOW = `item."lowQuantity" IS NOT NULL AND ${SELLABLE} <= item."lowQuantity"`;
export const IS_DAMAGED = 'item."damagedQty" > 0';
