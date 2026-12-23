import { BUYER_PHONE_FORMAT, type ParcelInput } from '@cod/shared';

const GRAMS_PER_KG = 1_000;

/** One parcel as `POST /parcels/` wants it (API-SOURCE.md). */
export interface YalidineParcel {
  readonly order_id: string;
  readonly from_wilaya_name: string;
  readonly firstname: string;
  readonly familyname: string;
  readonly contact_phone: string;
  readonly address: string;
  readonly to_commune_name: string;
  readonly to_wilaya_name: string;
  readonly product_list: string;
  readonly price: number;
  readonly do_insurance: boolean;
  readonly declared_value: number;
  readonly length: number;
  readonly width: number;
  readonly height: number;
  readonly weight: number;
  readonly freeshipping: boolean;
  readonly is_stopdesk: boolean;
  readonly stopdesk_id?: number;
  readonly has_exchange: boolean;
  readonly product_to_collect?: string;
}

/** The carrier's own names of where a parcel leaves from and goes to. */
export interface ParcelRoute {
  readonly from: string;
  readonly wilaya: string;
  readonly commune: string;
  readonly stopdeskId: number | null;
}

/** The phone as it is typed at home, which is the only form the carrier takes. */
function nationalPhone(e164: string): string {
  const { countryCode, trunkPrefix } = BUYER_PHONE_FORMAT;
  const international = `+${countryCode}`;
  return e164.startsWith(international) ? `${trunkPrefix}${e164.slice(international.length)}` : e164;
}

/** The first word and the rest; a single word is both, since the carrier wants two names. */
function namesOf(name: string): Pick<YalidineParcel, 'firstname' | 'familyname'> {
  const [firstname = '', ...rest] = name.trim().split(/\s+/);
  return { firstname, familyname: rest.length === 0 ? firstname : rest.join(' ') };
}

/** The parcel to send. The buyer pays exactly `collect`: `freeshipping` leaves the delivery fee to the sender (D5409). */
export function payloadOf(input: ParcelInput, { from, wilaya, commune, stopdeskId }: ParcelRoute): YalidineParcel {
  const { recipient, collect, items, note, weightGrams, exchangeOf, exchangeGoods, goodsValue } = input;
  const products = items.map(({ label, quantity }) => `${label} x${String(quantity)}`).join(', ');
  return {
    order_id: input.reference,
    from_wilaya_name: from,
    ...namesOf(recipient.name),
    contact_phone: nationalPhone(recipient.phoneE164),
    address: recipient.address ?? commune,
    to_commune_name: commune,
    to_wilaya_name: wilaya,
    // No source knows a remark field, so the note goes with the products (D5408).
    product_list: [products, note].filter((part) => part !== '').join('. '),
    price: collect,
    do_insurance: false,
    declared_value: goodsValue ?? collect,
    length: 0,
    width: 0,
    height: 0,
    weight: Math.ceil((weightGrams ?? 0) / GRAMS_PER_KG),
    freeshipping: true,
    is_stopdesk: stopdeskId !== null,
    ...(stopdeskId === null ? {} : { stopdesk_id: stopdeskId }),
    has_exchange: exchangeOf !== null,
    // Without a description, the old parcel's number tells the courier which goods to take.
    ...(exchangeOf === null ? {} : { product_to_collect: exchangeGoods ?? exchangeOf.trackingNumber }),
  };
}
