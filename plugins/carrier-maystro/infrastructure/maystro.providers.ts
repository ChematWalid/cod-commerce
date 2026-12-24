import type { CarrierAdapterKit, CarrierApiOptions } from '@cod/plugin-carriers';
import type { CarrierAccountView } from '@cod/shared';
import type { MaystroSystem } from '../domain/systems';
import { Destinations } from './destinations';
import { HistoryReader } from './history-reader';
import { MaystroAdapter } from './maystro.adapter';
import { ProductSync } from './product-sync';

/** What the platform's client is told about Maystro: one header signs in. */
export const MAYSTRO_LOGIN = {
  headersOf: ({ credentials }: CarrierAccountView) => ({ Authorization: `Token ${credentials['apiToken'] ?? ''}` }),
} satisfies Pick<CarrierApiOptions, 'headersOf'>;

/** The parts of the kit the adapter is built from. */
export type MaystroKit = Pick<CarrierAdapterKit, 'api' | 'places' | 'gate' | 'signals' | 'products'>;

/** The adapter of `system`. Its two hosts have a client each; both take their turns from the account's one pace. */
export function maystroAdapterOf(
  system: string,
  { baseUrl, ordersBaseUrl, requestRates, maxWeightGrams }: MaystroSystem,
  kit: MaystroKit,
  { now, random }: { readonly now: () => number; readonly random: () => number } = {
    now: Date.now,
    random: Math.random,
  },
): MaystroAdapter {
  const { places, gate, signals, products } = kit;
  const api = kit.api({ system, baseUrl, requestRates, ...MAYSTRO_LOGIN });
  const orders = kit.api({ system, baseUrl: ordersBaseUrl, requestRates, ...MAYSTRO_LOGIN });
  return new MaystroAdapter({
    ...{ system, api, orders, gate, maxWeightGrams, now },
    destinations: new Destinations({ system, api, places, signals }),
    products: new ProductSync({ api, products, now }),
    histories: new HistoryReader({ orders, now, random }),
  });
}
