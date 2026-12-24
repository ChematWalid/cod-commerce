import { type CarrierRate, carrierWilayasOf, MAX_DELIVERY_PRICE, type Province } from '@cod/shared';
import type { WilayaFee } from './answers';

/** The prices read from the carrier's list, and how many of them could not be used. */
export interface ReadRates {
  readonly rates: readonly CarrierRate[];
  readonly unreadable: number;
}

type Price = Pick<CarrierRate, 'home' | 'desk'>;

/** Whole DZD, or null. 0 is none, since it would sell a free delivery the merchant pays for. */
function priceOf(value: unknown): number | null {
  const price = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof price === 'number' && Number.isInteger(price) && price > 0 && price <= MAX_DELIVERY_PRICE
    ? price
    : null;
}

/** The carrier's prices for our wilaya: its own, or the dearest of those its communes came from (law 26-06). */
function priceFor({ code, towns = [] }: Province, prices: ReadonlyMap<number, Price>): Price | null {
  const own = prices.get(Number(code));
  if (own !== undefined) return own;
  const former = [...new Set(towns.flatMap(carrierWilayasOf))]
    .map((wilaya) => prices.get(wilaya))
    .filter((price) => price !== undefined);
  if (former.length === 0) return null;
  return { home: Math.max(...former.map(({ home }) => home)), desk: Math.max(...former.map(({ desk }) => desk)) };
}

/** Our wilayas priced from the carrier's list. A desk price of 0, or one we cannot read, takes the home price (D5703). */
export function ratesOf(fees: readonly WilayaFee[], provinces: readonly Province[]): ReadRates {
  const prices = new Map<number, Price>();
  let unreadable = 0;
  for (const { wilayaID, home: homeFee, stopdesk } of fees) {
    const home = priceOf(homeFee);
    const desk = priceOf(stopdesk);
    if (home === null || (desk === null && Number(stopdesk) !== 0)) unreadable += 1;
    if (home !== null) prices.set(wilayaID, { home, desk: desk ?? home });
  }
  const rates = provinces.flatMap((province) => {
    const price = priceFor(province, prices);
    return price === null ? [] : [{ provinceCode: province.code, codeOns: null, ...price }];
  });
  return { rates, unreadable };
}
