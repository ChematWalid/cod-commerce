import {
  presetDaysOf,
  profitRangeQuerySchema,
  readUrlState,
  REPORT_PRESETS,
  type ReportDays,
  type ReportPreset,
  urlDay,
  urlMatching,
  urlOneOf,
  urlParamsOf,
  type UrlReaders,
} from '@cod/shared';

export const CUSTOM_DAYS = 'custom';
export const DAYS_CHOICES = [...REPORT_PRESETS, CUSTOM_DAYS] as const;
export type DaysChoice = ReportPreset | typeof CUSTOM_DAYS;

const FIRST_CHOICE: DaysChoice = 'this-month';

export interface ReportSearch {
  readonly days?: DaysChoice;
  readonly from?: string;
  readonly to?: string;
  readonly store?: string;
}

export const urlId = urlMatching(/^[1-9]\d{0,18}$/);

export const RANGE_READERS: UrlReaders<ReportSearch> = {
  days: urlOneOf(DAYS_CHOICES),
  from: urlDay,
  to: urlDay,
  store: urlId,
};

export const parseReportSearch = (raw: Readonly<Record<string, unknown>>): ReportSearch =>
  readUrlState(RANGE_READERS, raw);

export const withReportChange = <S extends ReportSearch>(search: S, change: Partial<S>): S => ({
  ...search,
  ...change,
});

export const daysChosen = ({ days }: ReportSearch): DaysChoice => days ?? FIRST_CHOICE;

export function rangeShown(search: ReportSearch, today: string): Partial<ReportDays> {
  const chosen = daysChosen(search);
  return chosen === CUSTOM_DAYS ? { from: search.from, to: search.to } : presetDaysOf(chosen, today);
}

export function withDays(choice: DaysChoice, search: ReportSearch, today: string): Partial<ReportSearch> {
  const { from, to } = choice === CUSTOM_DAYS ? rangeShown(search, today) : {};
  return { days: choice, from, to };
}

export type ReportParams = Readonly<Record<string, string>>;

export function reportParamsOf(search: ReportSearch, today: string): ReportParams | null {
  const params = urlParamsOf({ ...rangeShown(search, today), storeId: search.store });
  return profitRangeQuerySchema.safeParse(params).success ? params : null;
}
