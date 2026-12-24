import type { ParcelInput } from '@cod/shared';

const GRAMS_PER_KG = 1_000;
/** The carrier's longest texts. */
const NAME_MAX = 100;
const PRODUCT_NAME_MAX = 100;
const DESCRIPTION_MAX = 250;

/** One parcel as the carrier's creates want it (API-SOURCE.md). */
export interface ZrParcel {
  readonly customer: {
    readonly customerId: string;
    readonly name: string;
    readonly phone: { readonly number1: string };
  };
  readonly deliveryAddress: {
    readonly cityTerritoryId: string;
    readonly districtTerritoryId: string;
    readonly street?: string;
  };
  readonly hubId?: string;
  readonly orderedProducts: readonly {
    readonly productName: string;
    readonly unitPrice: number;
    readonly quantity: number;
    readonly stockType: 'none';
  }[];
  readonly deliveryType: 'home' | 'pickup-point';
  readonly description: string;
  readonly amount: number;
  readonly stateId: string;
  readonly weight?: { readonly weight: number };
  readonly externalId: string;
}

/** The carrier's own ids of where a parcel goes, of the state it starts in, and of a buyer it does not know. */
export interface ParcelRoute {
  readonly wilayaId: string;
  readonly communeId: string;
  /** Null for a home parcel. */
  readonly hubId: string | null;
  readonly stateId: string;
  readonly customerId: string;
}

/** `text` within `max`, never ending in half a character. */
const cut = (text: string, max: number): string => text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '');

/** The products and then the note, which is kept whole when the products are what is too long: they are also listed. */
function descriptionOf({ items, note }: ParcelInput): string {
  const products = items.map(({ label, quantity }) => `${label} x${String(quantity)}`).join(', ');
  const tail = note === '' ? '' : `. ${note}`;
  return cut(`${cut(products, Math.max(0, DESCRIPTION_MAX - tail.length))}${tail}`, DESCRIPTION_MAX);
}

/** The parcel to send. The buyer pays exactly `collect`: the carrier's `amount` includes the delivery fee. */
export function payloadOf(
  input: ParcelInput,
  { wilayaId, communeId, hubId, stateId, customerId }: ParcelRoute,
): ZrParcel {
  const { recipient, items, weightGrams } = input;
  return {
    customer: { customerId, name: cut(recipient.name, NAME_MAX), phone: { number1: recipient.phoneE164 } },
    deliveryAddress: {
      cityTerritoryId: wilayaId,
      districtTerritoryId: communeId,
      ...(recipient.address === null ? {} : { street: recipient.address }),
    },
    ...(hubId === null ? {} : { hubId }),
    orderedProducts: items.map(({ label, quantity }) => ({
      productName: cut(label.replaceAll('|', ' '), PRODUCT_NAME_MAX),
      // We know what the parcel collects, not what each product costs: 0 is allowed, and a guess would be a false price.
      unitPrice: 0,
      quantity,
      stockType: 'none',
    })),
    deliveryType: hubId === null ? 'home' : 'pickup-point',
    description: descriptionOf(input),
    amount: input.collect,
    stateId,
    ...(weightGrams === null || weightGrams <= 0 ? {} : { weight: { weight: weightGrams / GRAMS_PER_KG } }),
    externalId: input.reference,
  };
}
