import { BUYER_PHONE_FORMAT, type ParcelInput } from '@cod/shared';
import { PAYLOAD_TEXT_MAX } from './constants';
import { cutText } from './text';

const GRAMS_PER_KG = 1_000;
const TYPES = { delivery: 1, exchange: 2 } as const;

/** One parcel as `POST create/orders` wants it (API-SOURCE.md). */
export interface EcotrackParcel {
  readonly reference: string;
  readonly nom_client: string;
  readonly telephone: string;
  readonly adresse: string;
  readonly code_postal?: string;
  readonly commune: string;
  readonly code_wilaya: number;
  readonly montant: number;
  readonly remarque: string;
  readonly produit: string;
  readonly stock: 0;
  readonly type: (typeof TYPES)[keyof typeof TYPES];
  readonly stop_desk: 0 | 1;
  readonly weight?: number;
  readonly produit_a_recuperer?: string;
}

/** Where a parcel goes, in the carrier's own numbers and names. */
export interface ParcelRoute {
  readonly wilayaId: number;
  readonly commune: string;
  readonly postalCode: string | null;
}

/** The phone as it is typed at home, which is the only form the carrier takes. */
function nationalPhone(e164: string): string {
  const { countryCode, trunkPrefix } = BUYER_PHONE_FORMAT;
  const international = `+${countryCode}`;
  return e164.startsWith(international) ? `${trunkPrefix}${e164.slice(international.length)}` : e164;
}

const cut = (text: string): string => cutText(text, PAYLOAD_TEXT_MAX);

/** The parcel to send. `montant` is all the buyer pays, the delivery included. */
export function payloadOf(input: ParcelInput, { wilayaId, commune, postalCode }: ParcelRoute): EcotrackParcel {
  const { recipient, items, weightGrams, exchangeOf, exchangeGoods } = input;
  return {
    reference: input.reference,
    nom_client: cut(recipient.name.trim()),
    telephone: nationalPhone(recipient.phoneE164),
    adresse: cut(recipient.address ?? commune),
    ...(postalCode === null ? {} : { code_postal: postalCode }),
    commune,
    code_wilaya: wilayaId,
    montant: input.collect,
    remarque: cut(input.note),
    produit: cut(items.map(({ label, quantity }) => `${label} x${String(quantity)}`).join(', ')),
    stock: 0,
    type: exchangeOf === null ? TYPES.delivery : TYPES.exchange,
    stop_desk: input.deliveryType === 'desk' ? 1 : 0,
    ...(weightGrams === null ? {} : { weight: Math.ceil(weightGrams / GRAMS_PER_KG) }),
    // Without a description, the old parcel's number tells the courier which goods to take.
    ...(exchangeOf === null ? {} : { produit_a_recuperer: cut(exchangeGoods ?? exchangeOf.trackingNumber) }),
  };
}
