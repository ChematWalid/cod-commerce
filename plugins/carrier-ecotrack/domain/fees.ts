import { type CarrierRate, MAX_DELIVERY_PRICE, type Province, type Town } from '@cod/shared';
import type { FeesAnswer } from './answers';
import { carrierWilayasOf } from './place-match';

/** The prices read from the carrier's fee table, and how many of them could not be used. */
export interface ReadRates {
  readonly rates: readonly CarrierRate[];
  readonly unreadable: number;
}

type RawPrice = FeesAnswer['livraison'][number]['tarif'];
type Price = Pick<CarrierRate, 'home' | 'desk'>;

const WHOLE = /^\d+(?:\.0+)?$/;

/** A price we can use: whole DZD. 0 is none, since it would sell a free delivery the merchant pays for. */
function priceOf(raw: RawPrice): number | null {
  const price = WHOLE.test(String(raw).trim()) ? Number(raw) : 0;
  return price > 0 && price <= MAX_DELIVERY_PRICE ? price : null;
}

/** The carrier writes 0 for what it does not offer. */
const isUnreadable = (raw: RawPrice): boolean => raw !== null && priceOf(raw) === null && Number(raw) !== 0;

/** The price of `town` under the first of its wilayas the carrier lists; null when that one has no home price. */
function priceAt(town: Town, prices: ReadonlyMap<number, Price | null>): Price | null {
  const listed = carrierWilayasOf(town).find((id) => prices.has(id));
  return listed === undefined ? null : (prices.get(listed) ?? null);
}

/** The rows of one wilaya: its own price is the highest of its communes', so it never undercharges (D5410, D5512). */
function rowsOf({ code, towns = [] }: Province, prices: ReadonlyMap<number, Price | null>): CarrierRate[] {
  const communes = towns.flatMap((town) => {
    const price = priceAt(town, prices);
    return price === null ? [] : [{ provinceCode: code, codeOns: town.codeOns, ...price }];
  });
  if (communes.length === 0) return [];
  const home = Math.max(...communes.map((commune) => commune.home));
  const desk = Math.max(...communes.map((commune) => commune.desk));
  return [
    { provinceCode: code, codeOns: null, home, desk },
    ...communes.filter((commune) => commune.home !== home || commune.desk !== desk),
  ];
}

/** Our wilayas, and the communes billed otherwise, priced from the carrier's fee table. */
export function ratesOf({ livraison }: FeesAnswer, provinces: readonly Province[]): ReadRates {
  const prices = new Map(
    livraison.map(({ wilaya_id, tarif, tarif_stopdesk }): [number, Price | null] => {
      const home = priceOf(tarif);
      return [wilaya_id, home === null ? null : { home, desk: priceOf(tarif_stopdesk) ?? home }];
    }),
  );
  const unreadable = livraison.flatMap((row) => [row.tarif, row.tarif_stopdesk]).filter(isUnreadable).length;
  return { rates: provinces.flatMap((province) => rowsOf(province, prices)), unreadable };
}
