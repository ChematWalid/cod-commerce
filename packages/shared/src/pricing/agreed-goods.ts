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

/** The delivery price an order keeps while its address has no price today; `isTyped` when staff typed it. */
export interface AgreedDelivery {
  readonly price: number;
  readonly isTyped: boolean;
}

export interface AgreedDeliveries {
  readonly current: AgreedDelivery | null;
  readonly next: AgreedDelivery | null;
}

/** What an order holds at the prices agreed, with the lines of the order merged into it; read from stored orders, never from a request. */
export interface AgreedGoods {
  readonly own: readonly AgreedLine[];
  readonly merged: readonly AgreedLine[];
  readonly addons: readonly AgreedAddon[];
}
