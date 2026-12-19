/** The Admin API's answers for the create, duplicate and edit pages; an unset field arrives as `null`. */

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

/** Today's price of a cart: final only when `unavailableVariantIds` is empty and `deliveryPriced` is true. */
export interface QuoteDto {
  readonly total: number;
  readonly shipping: number;
  readonly discounts: number;
  readonly unavailableVariantIds: readonly string[];
  readonly deliveryPriced: boolean;
}

export interface PrefillItemDto {
  readonly variantId: string;
  readonly productId: string | null;
  readonly quantity: number;
}

/** The duplicate form's start (`CodOrderDuplicatePrefill`). */
export interface PrefillDto {
  readonly client: ClientDto;
  readonly items: readonly PrefillItemDto[];
  readonly original: { readonly total: number };
  readonly calculated: QuoteDto;
  readonly copiedFrom: string | null;
}

/** The order a create or duplicate placed. */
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
}

/** What an edit would do (`CodOrderEditPreview`): `delta` is `after.total` minus the stored total. */
export interface EditPreviewDto {
  readonly before: OrderTotalsDto;
  readonly after: OrderTotalsDto;
  readonly delta: number;
  readonly drift: number;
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
  readonly status: string;
  readonly variants: readonly PickerVariantDto[];
}

/** A commune of the geo data, or of the stop-desk options. */
export interface CommuneDto {
  readonly codeOns: number;
  readonly name: string;
  readonly arabicName: string;
}
