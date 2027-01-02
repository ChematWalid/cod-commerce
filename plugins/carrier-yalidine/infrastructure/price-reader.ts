import type { AdapterSignals, CarrierApi, CarrierPlaces } from '@cod/plugin-carriers';
import { type CarrierAccountView, type CarrierCall, type CarrierRate, CarrierRateLimitedError } from '@cod/shared';
import { type FeesAnswer, feesAnswer } from '../domain/answers';
import { FEES_TTL_MS, PRICE_RETRY_SECONDS, PRICE_RUN_MS } from '../domain/constants';
import { ratesOf } from '../domain/rates';
import type { Destinations } from './destinations';

/** What {@link PriceReader} works with. */
export interface PriceReaderOptions {
  readonly system: string;
  readonly api: CarrierApi;
  readonly destinations: Destinations;
  readonly places: CarrierPlaces;
  readonly signals: AdapterSignals;
  readonly now: () => number;
}

/** Reads the prices of an account: one fee table per wilaya the carrier serves. */
export class PriceReader {
  constructor(private readonly options: PriceReaderOptions) {}

  /**
   * Every price, or null when the carrier does not know the account's departure wilaya. The tables are too many for one
   * call at the carrier's pace, so a run that is out of time throws and the next goes on from the ones kept; a part of
   * the prices is never answered. A complete read keeps none, so the next one asks for today's prices.
   *
   * @throws {CarrierRateLimitedError} to be asked again.
   */
  async read(account: CarrierAccountView, call: CarrierCall): Promise<readonly CarrierRate[] | null> {
    const { system, api, destinations, places, signals, now } = this.options;
    const startedAt = now();
    const from = await destinations.departureOf(account, call);
    if (from === null) {
      signals.problem({ system, operation: 'prices', problem: 'place_unmatched' });
      return null;
    }
    const fees = new Map<number, FeesAnswer>();
    const asked: { readonly path: string }[] = [];
    for (const to of await destinations.wilayas(account, call)) {
      if (!to.is_deliverable) continue;
      if (now() - startedAt > PRICE_RUN_MS) throw new CarrierRateLimitedError(PRICE_RETRY_SECONDS);
      const path = `fees/?from_wilaya_id=${String(from.id)}&to_wilaya_id=${String(to.id)}`;
      const table = { path, schema: feesAnswer, ttlMs: FEES_TTL_MS, operation: 'prices' } as const;
      fees.set(to.id, await api.remember(account, table, call));
      asked.push(table);
    }
    for (const table of asked) api.forget(account, table);
    const { rates, unmatched, unreadable } = ratesOf(fees, await places.all());
    if (unmatched > 0) signals.problem({ system, operation: 'prices', problem: 'place_unmatched' });
    if (unreadable > 0) signals.problem({ system, operation: 'prices', problem: 'price_unreadable' });
    return rates;
  }
}
