import { goodsTextWithin, nationalPhoneOf, type ParcelInput } from '@cod/shared';

/** The longest texts the carrier documents, in characters. */
const SHORT_TEXT = 100;
const LONG_TEXT = 255;

const JOINER = ' + ';
const SHORTENED_NAME_MIN = 8;

const HOME = '1';
const DESK = '2';
const NORMAL_DELIVERY = '1';

/** The carrier's own names of where a parcel goes. */
export interface ParcelDestination {
  readonly wilaya: number;
  readonly commune: string;
}

/** Cuts between characters, never inside one. */
const cut = (text: string, length: number): string => Array.from(text).slice(0, length).join('');

/** The first word and the rest; a single word is both, since the carrier wants two names. */
function namesOf(fullName: string): { readonly firstname: string; readonly name: string } {
  const [firstname = '', ...rest] = fullName.trim().split(/\s+/);
  return { firstname, name: rest.length === 0 ? firstname : rest.join(' ') };
}

/** One product text: the carrier's documents split a list at `|` in one place and at `,` in another. */
function productOf(items: ParcelInput['items']): string {
  const share = Math.floor(SHORT_TEXT / items.length) - JOINER.length;
  const goods = items.map(({ label, quantity }) => ({
    label: cut(
      label.replaceAll(/[,|\s]+/g, ' ').trim(),
      Math.max(SHORTENED_NAME_MIN, share - ` x${String(quantity)}`.length),
    ),
    quantity,
  }));
  return goodsTextWithin(goods, { max: SHORT_TEXT, joiner: JOINER, cut });
}

/**
 * The parameters of `insertCommande` without the key. The documents do not say whether the courier collects `price` or
 * `price` and the fee, so the fee is 0: either way the buyer pays exactly `collect` (D5700).
 */
export function paramsOf(input: ParcelInput, { wilaya, commune }: ParcelDestination): Readonly<Record<string, string>> {
  const { recipient, deliveryType, items, note, collect, reference } = input;
  const { firstname, name } = namesOf(recipient.name);
  return {
    name: cut(name, SHORT_TEXT),
    firstname: cut(firstname, SHORT_TEXT),
    // We have no address to give, and one source says the parameter must be there.
    mail: '',
    phone: nationalPhoneOf(recipient.phoneE164),
    address: cut(recipient.address ?? commune, LONG_TEXT),
    commune,
    fraisDeLivraison: '0',
    remarque: cut(note, LONG_TEXT),
    stop_desk: deliveryType === 'desk' ? DESK : HOME,
    wilaya: String(wilaya),
    product: productOf(items),
    price: String(collect),
    modeDeLivraison: NORMAL_DELIVERY,
    IdCommande: reference,
  };
}
