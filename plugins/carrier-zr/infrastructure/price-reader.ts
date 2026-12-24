import type { AdapterSignals, CarrierApi, CarrierPlaces } from '@cod/plugin-carriers';
import type { CarrierAccountView, CarrierCall, CarrierRate } from '@cod/shared';
import { ratesAnswer } from '../domain/answers';
import { ratesOf } from '../domain/rates';
import type { Destinations } from './destinations';

/** What {@link PriceReader} works with. */
export interface PriceReaderOptions {
  readonly system: string;
  readonly api: CarrierApi;
  readonly destinations: Pick<Destinations, 'territories'>;
  readonly places: CarrierPlaces;
  readonly signals: AdapterSignals;
}

/** Reads the prices of an account, which the carrier answers all at once. */
export class PriceReader {
  constructor(private readonly options: PriceReaderOptions) {}

  /** Every price, by our places; what could not be used is reported and left out. */
  async read(account: CarrierAccountView, call: CarrierCall): Promise<readonly CarrierRate[]> {
    const { system, api, destinations, places, signals } = this.options;
    const territories = await destinations.territories(account, call);
    const asked = { method: 'GET', path: 'delivery-pricing/rates', schema: ratesAnswer, operation: 'prices' } as const;
    const answer = await api.ask(account, asked, call);
    const { rates, unmatched, unreadable } = ratesOf(answer.rates, territories, await places.all());
    if (unmatched > 0) signals.problem({ system, operation: 'prices', problem: 'place_unmatched' });
    if (unreadable > 0) signals.problem({ system, operation: 'prices', problem: 'price_unreadable' });
    return rates;
  }
}
