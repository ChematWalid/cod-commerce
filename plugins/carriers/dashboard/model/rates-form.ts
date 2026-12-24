import { type CarrierRefundRates, MONEY_MAX_DZD, wholeNumberOf } from '@cod/shared';

/** The two amounts as typed. */
export interface RatesForm {
  readonly home: string;
  readonly desk: string;
}

export const ratesFormOf = ({ home, desk }: CarrierRefundRates): RatesForm => ({
  home: home === null ? '' : String(home),
  desk: desk === null ? '' : String(desk),
});

/** The body to save, an empty amount as null; null when either text is not a whole amount. */
export function ratesBodyOf(form: RatesForm): CarrierRefundRates | null {
  const home = wholeNumberOf(form.home, MONEY_MAX_DZD);
  const desk = wholeNumberOf(form.desk, MONEY_MAX_DZD);
  return home === undefined || desk === undefined ? null : { home, desk };
}
