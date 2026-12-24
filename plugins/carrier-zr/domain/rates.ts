import { type CarrierRate, MAX_DELIVERY_PRICE, type Province } from '@cod/shared';
import type { Territory, TerritoryRate } from './answers';
import type { TerritoryIndex } from './territories';

/** The prices read from the carrier's list, and how much of it could not be used. */
export interface ReadRates {
  readonly rates: readonly CarrierRate[];
  /** Our communes, of wilayas the carrier lists, that it does not name once. */
  readonly unmatched: number;
  readonly unreadable: number;
}

/** What one place is billed; null means the carrier gives no price for the mode there. */
interface PlacePrice {
  readonly home: number | null;
  readonly desk: number | null;
}
type CommunePrice = PlacePrice & { readonly codeOns: number };

const HOME = 'home';
const DESK = 'pickup-point';

/** A price we can use: whole DZD. 0 is none, since it would sell a free delivery the merchant pays for. */
const isPrice = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) > 0 && Number(value) <= MAX_DELIVERY_PRICE;

const highest = (prices: readonly (number | null)[]): number | null => {
  const offered = prices.filter((price) => price !== null);
  return offered.length === 0 ? null : Math.max(...offered);
};

/** Reads the price of a place. A desk price where the carrier has no desk is not one. */
function priceReaderOf(rates: readonly TerritoryRate[]): (place: Territory) => PlacePrice {
  const byTerritory = new Map(rates.map((rate) => [rate.toTerritoryId, rate.deliveryPrices]));
  return ({ id, delivery }) => {
    const priceOf = (type: string): number | null => {
      const price = byTerritory.get(id)?.find(({ deliveryType }) => deliveryType === type)?.price;
      return isPrice(price) ? price : null;
    };
    return { home: priceOf(HOME), desk: delivery?.hasPickupPoint === false ? null : priceOf(DESK) };
  };
}

/** How many prices of a delivery are neither usable nor left empty; what a return costs is not read. */
const unreadableOf = (rates: readonly TerritoryRate[]): number =>
  rates
    .flatMap(({ deliveryPrices }) => deliveryPrices)
    .filter(({ deliveryType }) => deliveryType === HOME || deliveryType === DESK)
    .filter(({ price }) => (price ?? null) !== null && !isPrice(price)).length;

/**
 * The rows of one province: its own price is the carrier's for the wilaya, else the highest of the communes', so it
 * never undercharges (D5410), and a mode a commune lacks takes the province's. Without any home price it has no row;
 * without a desk price it takes home's.
 */
function rowsOf(
  { code }: Province,
  { wilayas, communes }: { readonly wilayas: readonly PlacePrice[]; readonly communes: readonly CommunePrice[] },
): CarrierRate[] {
  const priced = (mode: 'home' | 'desk') =>
    highest(wilayas.map((place) => place[mode])) ?? highest(communes.map((place) => place[mode]));
  const home = priced('home');
  if (home === null) return [];
  const desk = priced('desk') ?? home;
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

/** Our provinces and communes priced from the carrier's list, which names places by its own ids. */
export function ratesOf(
  answered: readonly TerritoryRate[],
  index: TerritoryIndex,
  provinces: readonly Province[],
): ReadRates {
  const priceOf = priceReaderOf(answered);
  const rates: CarrierRate[] = [];
  let unmatched = 0;
  for (const province of provinces) {
    const wilayas = new Set<Territory>();
    const communes: CommunePrice[] = [];
    for (const town of province.towns ?? []) {
      const wilaya = index.wilayaOf(town);
      if (wilaya === undefined) continue;
      wilayas.add(wilaya);
      const commune = index.communeOf(wilaya, town);
      if (commune === undefined) unmatched += 1;
      else communes.push({ codeOns: town.codeOns, ...priceOf(commune) });
    }
    rates.push(...rowsOf(province, { wilayas: [...wilayas].map(priceOf), communes }));
  }
  return { rates, unmatched, unreadable: unreadableOf(answered) };
}
