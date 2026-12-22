import { describe, expect, it } from 'vitest';
import type { CommuneRateRow, WilayaRateRow } from '../../domain/fee-group';
import { type DeliveryMethod, quoteDelivery, type QuoteTown } from '../../domain/quote';
import {
  commune,
  DESK_ONLY_TOWN,
  HOME_ONLY_TOWN,
  input,
  STOPDESK_TOWN,
  UNRESOLVED,
  WILAYA,
} from '../support/quote-fixtures';

/** One combination of the D3125 dimensions. */
interface TruthRow {
  readonly label: string;
  readonly communeRate: CommuneRateRow | null;
  readonly rate: WilayaRateRow;
  readonly town: QuoteTown | null;
  readonly method: DeliveryMethod;
  /** The fee and its layer, written out from D3125 and issue 359. */
  readonly price: { readonly baseFee: number; readonly source: 'commune' | 'wilaya' };
}

/** A method's price, written out from D3125. */
type MethodPrices = Readonly<Record<DeliveryMethod, number>>;

/** A price layer of the matrix: the row fields it sets and the price D3125 says it gives (`null`: it inherits). */
interface PriceCase<Fields, Expected extends MethodPrices | null> {
  readonly fields: Fields;
  readonly expected: Expected;
}

const COMMUNE_PRICES: Readonly<Record<string, PriceCase<Partial<CommuneRateRow> | null, MethodPrices | null>>> = {
  absent: { fields: null, expected: null },
  'price null': { fields: {}, expected: null },
  'base only': { fields: { baseHome: 700, baseDesk: 450 }, expected: { home: 700, desk: 450 } },
  override: {
    fields: { baseHome: 700, baseDesk: 450, overrideHome: 720, overrideDesk: 470 },
    expected: { home: 720, desk: 470 },
  },
};
/** The wilaya row's prices: its bases (600 / 400) alone, or overridden. */
const WILAYA_PRICES: Readonly<Record<string, PriceCase<Partial<WilayaRateRow>, MethodPrices>>> = {
  base: { fields: {}, expected: { home: 600, desk: 400 } },
  override: { fields: { overrideHome: 650, overrideDesk: 380 }, expected: { home: 650, desk: 380 } },
};
const SWITCHES = [null, true, false] as const;
const TOWNS: Readonly<Record<string, QuoteTown | null>> = {
  none: null,
  stopdesk: STOPDESK_TOWN,
  'home only': HOME_ONLY_TOWN,
  'desk only': DESK_ONLY_TOWN,
};
const METHODS: readonly DeliveryMethod[] = ['home', 'desk'];

/** The commune row of a combination: none when it sets neither a price nor a switch. */
function communeRowOf(
  prices: Partial<CommuneRateRow> | null,
  deliveryEnabled: boolean | null,
  deskEnabled: boolean | null,
): CommuneRateRow | null {
  if (prices === null && deliveryEnabled === null && deskEnabled === null) return null;
  return commune({ ...(prices ?? {}), deliveryEnabled, deskEnabled });
}

/** The merchant's own price (commune, else wilaya) beats the carrier's bases (issue 359). */
function priceOf(
  [communeLabel, commune]: readonly [string, PriceCase<unknown, MethodPrices | null>],
  [wilayaLabel, wilaya]: readonly [string, PriceCase<unknown, MethodPrices>],
  method: DeliveryMethod,
): TruthRow['price'] {
  const merchantWilaya = wilayaLabel === 'override' && communeLabel !== 'override';
  if (commune.expected === null || merchantWilaya) return { baseFee: wilaya.expected[method], source: 'wilaya' };
  return { baseFee: commune.expected[method], source: 'commune' };
}

/** Every combination: commune prices × commune switches × wilaya prices × wilaya switches × town × method. */
function allRows(): TruthRow[] {
  return Object.entries(COMMUNE_PRICES).flatMap(([priceLabel, communePrices]) =>
    SWITCHES.flatMap((delivery) =>
      SWITCHES.flatMap((desk) =>
        Object.entries(WILAYA_PRICES).flatMap(([wilayaLabel, wilayaPrices]) =>
          [true, false].flatMap((wilayaDelivery) =>
            [true, false].flatMap((wilayaDesk) =>
              Object.entries(TOWNS).flatMap(([townLabel, town]) =>
                METHODS.map((method) => ({
                  label: [
                    method,
                    `commune ${priceLabel} delivery=${String(delivery)} desk=${String(desk)}`,
                    `wilaya ${wilayaLabel} delivery=${String(wilayaDelivery)} desk=${String(wilayaDesk)}`,
                    `town ${townLabel}`,
                  ].join(', '),
                  communeRate: communeRowOf(communePrices.fields, delivery, desk),
                  rate: { ...WILAYA, ...wilayaPrices.fields, deliveryEnabled: wilayaDelivery, deskEnabled: wilayaDesk },
                  town,
                  method,
                  price: priceOf([priceLabel, communePrices], [wilayaLabel, wilayaPrices], method),
                })),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

/**
 * D3125, read row by row: home = delivery && (no town or a home-delivery town), as geo narrows the commune list
 * (D3133); desk = delivery && desk switch && (no town or a stop-desk town).
 */
function isOffered({ communeRate, rate, town, method }: TruthRow): boolean {
  const delivers = communeRate?.deliveryEnabled ?? rate.deliveryEnabled;
  if (method === 'home') return delivers && townAllows(town, 'isHomeDelivery');
  const deskOn = communeRate?.deskEnabled ?? rate.deskEnabled;
  return delivers && deskOn && townAllows(town, 'isStopdesk');
}

/** No named commune allows every method; a named one only those its reference flag says. */
const townAllows = (town: QuoteTown | null, flag: keyof QuoteTown): boolean => town === null || town[flag];

/**
 * Every combination of the D3125 dimensions, checked against the truth table read row by row: price = commune
 * `override ?? base` (source commune), else wilaya `override ?? base` (source wilaya); delivery = commune switch ??
 * wilaya switch; desk = delivery && (commune desk ?? wilaya desk) && (no town or the town's stop desk); home = delivery
 * && (no town or the town's home delivery).
 */
describe('quoteDelivery: the whole D3125 truth table', () => {
  it.each(allRows())('$label', (row) => {
    // Arrange
    const expected = isOffered(row) ? { resolved: true, ...row.price } : UNRESOLVED;

    // Act
    const quote = quoteDelivery(
      input({ communeRate: row.communeRate, rate: row.rate, town: row.town, method: row.method }),
    );

    // Assert
    expect(quote).toMatchObject(expected);
  });
});
