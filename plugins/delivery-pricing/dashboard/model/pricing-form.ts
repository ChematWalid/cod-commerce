import { WILAYAS, type WilayaCode } from '@cod/shared';
import type { FeeGroupDto, FeeRateDto } from '../dto';

export interface PricingRow {
  readonly provinceCode: WilayaCode;
  readonly homePrice: string;
  readonly deskPrice: string;
  readonly deliveryEnabled: boolean;
  readonly deskEnabled: boolean;
  readonly baseHomePrice: number;
  readonly baseDeskPrice: number;
  readonly homeSet: boolean;
  readonly deskSet: boolean;
}

/** The pricing option editor's state; numbers stay text until the save parses them. */
export interface PricingForm {
  readonly name: string;
  /** One of the business's carrier accounts, or null for none. */
  readonly carrierId: string | null;
  readonly chargeOverweight: boolean;
  readonly overweightAllowanceKg: string;
  readonly overweightRate: string;
  readonly rows: readonly PricingRow[];
}

type RowPrices = (rate: FeeRateDto) => Pick<PricingRow, 'homePrice' | 'deskPrice' | 'homeSet' | 'deskSet'>;

const effectivePrices: RowPrices = (rate) => ({
  homePrice: String(rate.homePrice),
  deskPrice: String(rate.deskPrice),
  homeSet: rate.homeSet,
  deskSet: rate.deskSet,
});
const basePrices = (rate: Pick<FeeRateDto, 'baseHomePrice' | 'baseDeskPrice'>): ReturnType<RowPrices> => ({
  homePrice: String(rate.baseHomePrice),
  deskPrice: String(rate.baseDeskPrice),
  homeSet: false,
  deskSet: false,
});

/** The rows of `group` in the order of `WILAYAS`; a wilaya the answer lacks is left out (the save then refuses). */
function rowsOf(group: FeeGroupDto, prices: RowPrices): PricingRow[] {
  const byCode = new Map(group.rates.map((rate) => [rate.provinceCode, rate]));
  return WILAYAS.flatMap(({ code }) => {
    const rate = byCode.get(code);
    if (rate === undefined) return [];
    return [
      {
        provinceCode: code,
        ...prices(rate),
        deliveryEnabled: rate.deliveryEnabled,
        deskEnabled: rate.deskEnabled,
        baseHomePrice: rate.baseHomePrice,
        baseDeskPrice: rate.baseDeskPrice,
      },
    ];
  });
}

const settingsOf = (group: FeeGroupDto) => ({
  chargeOverweight: group.chargeOverweight,
  overweightAllowanceKg: String(group.overweightAllowanceKg),
  overweightRate: String(group.overweightRate),
});

/** The form of a stored group: its effective prices (override ?? base). */
export function pricingFormOf(group: FeeGroupDto): PricingForm {
  return { name: group.name, carrierId: group.carrierId, ...settingsOf(group), rows: rowsOf(group, effectivePrices) };
}

/**
 * The form of a new pricing option: the store's "Platform default prices" table (`template`) at its base prices, so
 * nothing starts overridden (D3138), with its switches and overweight settings, no name and no carrier.
 */
export function newPricingFormOf(template: FeeGroupDto): PricingForm {
  return { name: '', carrierId: null, ...settingsOf(template), rows: rowsOf(template, basePrices) };
}

/** The whole DZD a typed price holds, or NaN when it is not a whole number. */
export function priceOf(text: string): number {
  const trimmed = text.trim();
  return /^-?\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
}

export const rowHasSetPrice = (row: PricingRow): boolean => row.homeSet || row.deskSet;

/** What one row's edit may change. */
export type RowChange = Partial<Pick<PricingRow, 'homePrice' | 'deskPrice' | 'deliveryEnabled' | 'deskEnabled'>>;

export const withTyped = (row: PricingRow, change: RowChange): PricingRow => ({
  ...row,
  ...change,
  homeSet: row.homeSet || change.homePrice !== undefined,
  deskSet: row.deskSet || change.deskPrice !== undefined,
});

const withRowMapped = (
  form: PricingForm,
  provinceCode: WilayaCode,
  change: (row: PricingRow) => PricingRow,
): PricingForm => ({
  ...form,
  rows: form.rows.map((row) => (row.provinceCode === provinceCode ? change(row) : row)),
});

export const withRow = (form: PricingForm, provinceCode: WilayaCode, change: RowChange): PricingForm =>
  withRowMapped(form, provinceCode, (row) => withTyped(row, change));

export const withRowReset = (form: PricingForm, provinceCode: WilayaCode): PricingForm =>
  withRowMapped(form, provinceCode, (row) => ({ ...row, ...basePrices(row) }));
