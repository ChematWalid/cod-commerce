/** The answers for the create, duplicate, exchange and edit pages; an unset GraphQL field arrives as `null`. */
import type { ExchangeableItem, ExchangeAmounts, ExchangeReason, LineProblem, PackedUnits } from '@cod/shared';

/** The buyer as the server returns and accepts one (`CodOrderClient`). */
export interface ClientDto {
  readonly name: string;
  readonly phone: string;
  readonly wilayaCode: string;
  readonly communeOns: string;
  readonly address: string | null;
  readonly deliveryType: string;
  readonly note: string | null;
}

/** Today's price of a cart: final only when `lineProblems` is empty and `deliveryPriced` is true. */
export interface QuoteDto {
  readonly total: number;
  readonly shipping: number;
  readonly discounts: number;
  readonly lineProblems: readonly LineProblem[];
  readonly deliveryPriced: boolean;
}

export interface PrefillItemDto {
  readonly variantId: string;
  readonly productId: string | null;
  readonly quantity: number;
  readonly contents: readonly PackedUnits[] | null;
}

/** The duplicate form's start (`CodOrderDuplicatePrefill`). */
export interface PrefillDto {
  readonly client: ClientDto;
  readonly items: readonly PrefillItemDto[];
  readonly original: { readonly total: number };
  readonly calculated: QuoteDto;
  readonly copiedFrom: string | null;
}

/** What the exchange form starts from (the duplicate's prefill and the lines that can come back), or why it cannot. */
export type ExchangePrefillDto =
  | { readonly eligible: false; readonly reason: ExchangeReason }
  | (PrefillDto & { readonly eligible: true; readonly returnable: readonly ExchangeableItem[] });

/** The server's price of an exchange: the new order's, with its credit and what is left to collect or give back. */
export type ExchangeQuoteDto = QuoteDto & ExchangeAmounts;

/** The order a create, duplicate or exchange placed. */
export interface PlacedOrderDto {
  readonly id: string;
  readonly orderNumber: string;
  readonly status: string;
}

export interface OrderTotalsDto {
  readonly goods: number;
  readonly shipping: number;
  readonly discounts: number;
  readonly total: number;
}

/** One priced line of an edit preview. */
export interface EditPreviewLineDto {
  readonly variantId: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly lineTotal: number;
  readonly contents: readonly PackedUnits[] | null;
}

/** What an edit would do (`CodOrderEditPreview`): `delta` is `after.total` minus the stored total. */
export interface EditPreviewDto {
  readonly before: OrderTotalsDto | null;
  readonly after: OrderTotalsDto;
  readonly delta: number;
  readonly drift: number | null;
  readonly lines: readonly EditPreviewLineDto[];
}

/** A variant the picker offers. */
export interface PickerVariantDto {
  readonly id: string;
  readonly name: string;
  readonly sku: string;
  readonly price: number;
  readonly isHidden: boolean;
}

/** A product the picker lists, with its variants (`catalogProducts`). */
export interface PickerProductDto {
  readonly id: string;
  readonly title: string;
  readonly type: string;
  readonly status: string;
  readonly variants: readonly PickerVariantDto[];
}

/** A commune of the geo data, or of the stop-desk options. */
export interface CommuneDto {
  readonly codeOns: number;
  readonly name: string;
  readonly arabicName: string;
}
