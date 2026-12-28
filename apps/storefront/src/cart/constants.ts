/** Longest product name or variant label a cart line keeps for display; a longer stored one is dropped (D3308). */
export const DISPLAY_NAME_MAX = 200;

/** Longest image storage path a cart line keeps for display. */
export const DISPLAY_IMAGE_PATH_MAX = 512;

/** What joins a product name and its variant label on one line ("Wool Scarf · Red"). */
export const DISPLAY_NAME_SEPARATOR = ' · ';

/** The edge of a cart line's image, in CSS pixels; the loader picks the nearest asset preset. */
export const CART_LINE_IMAGE_SIZE = 96;

export const cartLineInfoId = (variantId: string): string => `cart-line-info-${variantId}`;
