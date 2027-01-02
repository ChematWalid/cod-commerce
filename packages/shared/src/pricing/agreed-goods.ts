import type { CartLineFacts } from './pack-contents';

export interface AgreedLine extends CartLineFacts {
  readonly productId: string;
  readonly agreedPrice: number;
}

export interface AgreedAddon {
  readonly offerId: string;
  readonly variantId: string;
  readonly productId: string;
  readonly agreedPrice: number;
}

/** What an order holds at the prices agreed, with the lines of the order merged into it; read from stored orders, never from a request. */
export interface AgreedGoods {
  readonly own: readonly AgreedLine[];
  readonly merged: readonly AgreedLine[];
  readonly addons: readonly AgreedAddon[];
}
