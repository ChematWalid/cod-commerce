import { type CarrierRate, MAX_DELIVERY_PRICE, type Province, type Town } from '@cod/shared';
import type { FeesAnswer } from './answers';
import { carrierWilayasOf, nameKey } from './place-match';

/** The prices read from the carrier's fee tables, and how much of them could not be used. */
export interface ReadRates {
  readonly rates: readonly CarrierRate[];
  /** Our communes, of wilayas the carrier serves, that its tables do not name once. */
  readonly unmatched: number;
  readonly unreadable: number;
}

type CommuneFee = FeesAnswer['per_commune'][string];

/** What one commune is billed; null means the mode is not offered there. */
interface CommunePrice {
  readonly codeOns: number;
  readonly home: number | null;
  readonly desk: number | null;
}

/** A price we can use: whole DZD. 0 is none, since it would sell a free delivery the merchant pays for. */
const isPrice = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) > 0 && Number(value) <= MAX_DELIVERY_PRICE;
const priceOf = (value: unknown): number | null => (isPrice(value) ? value : null);
const isUnreadable = (value: unknown): boolean => value !== null && !isPrice(value);

/** The entries of `town` under the first of its wilayas the carrier serves; undefined when it serves none. */
function feesOf(town: Town, fees: ReadonlyMap<number, FeesAnswer>): readonly CommuneFee[] | undefined {
  const table = carrierWilayasOf(town)
    .map((id) => fees.get(id))
    .find((candidate) => candidate !== undefined);
  const key = nameKey(town.name);
  return table && Object.values(table.per_commune).filter((fee) => nameKey(fee.commune_name) === key);
}

const highest = (prices: readonly (number | null)[]): number | null => {
  const offered = prices.filter((price) => price !== null);
  return offered.length === 0 ? null : Math.max(...offered);
};

/**
 * The rows of one wilaya: its own price is the highest of its communes', so it never undercharges (D5410), and a mode a
 * commune lacks takes the wilaya's. A wilaya without any home price has no row; one without a desk price takes home's.
 */
function rowsOf({ code }: Province, communes: readonly CommunePrice[]): CarrierRate[] {
  const home = highest(communes.map((commune) => commune.home));
  if (home === null) return [];
  const desk = highest(communes.map((commune) => commune.desk)) ?? home;
  return [
    { provinceCode: code, codeOns: null, home, desk },
    ...communes
      .filter((commune) => commune.home !== null || commune.desk !== null)
      .map((commune) => ({
        provinceCode: code,
        codeOns: commune.codeOns,
        home: commune.home ?? home,
        desk: commune.desk ?? desk,
      })),
  ];
}

/** Our wilayas and communes priced from the carrier's fee tables, by the carrier's wilaya number. */
export function ratesOf(fees: ReadonlyMap<number, FeesAnswer>, provinces: readonly Province[]): ReadRates {
  const rates: CarrierRate[] = [];
  let unmatched = 0;
  let unreadable = 0;
  for (const province of provinces) {
    const communes: CommunePrice[] = [];
    for (const town of province.towns ?? []) {
      const entries = feesOf(town, fees);
      if (entries === undefined) continue;
      const [fee, ...others] = entries;
      if (fee === undefined || others.length > 0) {
        unmatched += 1;
        continue;
      }
      unreadable += [fee.express_home, fee.express_desk].filter(isUnreadable).length;
      communes.push({ codeOns: town.codeOns, home: priceOf(fee.express_home), desk: priceOf(fee.express_desk) });
    }
    rates.push(...rowsOf(province, communes));
  }
  return { rates, unmatched, unreadable };
}
