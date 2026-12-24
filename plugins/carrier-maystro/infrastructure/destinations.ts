import type { AdapterSignals, CarrierApi, CarrierPlaces } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  type CarrierCall,
  carrierJsonOf,
  type CarrierRejection,
  carrierWilayasOf,
  nameKey,
  type ParcelInput,
} from '@cod/shared';
import { communeList, deliveryPrice, wilayaList } from '../domain/answers';
import { DELIVERY_TYPES, REFERENCE_TTL_MS } from '../domain/constants';
import type { OrderPlace } from '../domain/order-payload';

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;

/** `language=fr` gives the names in Latin letters, as ours are; country 1 is Algeria. */
export const WILAYAS_PATH = 'shared/wilayas/?country=1&language=fr';

/** Where the carrier takes a parcel, in its own numbers, or why it cannot. */
export type Destination =
  | ({ readonly ok: true } & OrderPlace)
  | { readonly ok: false; readonly reason: Extract<CarrierRejection, 'provinceUnavailable' | 'townUnavailable'> };

const NO_PROVINCE: Destination = { ok: false, reason: 'provinceUnavailable' };
const NO_TOWN: Destination = { ok: false, reason: 'townUnavailable' };

/** What {@link Destinations} works with. */
export interface DestinationsOptions {
  readonly system: string;
  readonly api: CarrierApi;
  readonly places: CarrierPlaces;
  readonly signals: AdapterSignals;
}

/**
 * Finds our wilayas and communes in the carrier's own lists: the wilaya by its number, the commune by its name. A name
 * found nowhere, or twice, is refused and reported; no nearest one is ever guessed.
 */
export class Destinations {
  constructor(private readonly options: DestinationsOptions) {}

  /** The carrier's numbers for the recipient's wilaya and commune. */
  async resolve(
    account: CarrierAccountView,
    { recipient, deliveryType }: Pick<ParcelInput, 'recipient' | 'deliveryType'>,
    call: CarrierCall,
  ): Promise<Destination> {
    const { api, places, signals, system } = this.options;
    const kept = { ttlMs: REFERENCE_TTL_MS, operation: 'places' } as const;
    const province = await places.provinceOf(recipient.wilayaCode);
    const town = province?.towns?.find(({ codeOns }) => codeOns === recipient.communeOns);
    if (town === undefined) return NO_TOWN;
    const listed = await api.remember(account, { path: WILAYAS_PATH, schema: wilayaList, ...kept }, call);
    const wilaya = carrierWilayasOf(town).find((id) => listed.some(([number]) => number === id));
    if (wilaya === undefined) return NO_PROVINCE;

    const path = `shared/communes/?wilaya=${String(wilaya)}`;
    const communes = await api.remember(account, { path, schema: communeList, ...kept }, call);
    const key = nameKey(town.name);
    const [commune, ...others] = communes.filter((row) => row.wilaya === wilaya && nameKey(row.name) === key);
    if (commune === undefined || others.length > 0) {
      signals.problem({ system, operation: 'places', problem: 'place_unmatched' });
      return NO_TOWN;
    }
    if (deliveryType === 'desk' && !(await this.hasDesk(account, commune.id, call))) return NO_TOWN;
    return { ok: true, wilaya, commune: commune.id, communeName: commune.name };
  }

  /** The carrier lists no desks: that it has no price for a desk parcel to the commune is what it documents. */
  private async hasDesk(account: CarrierAccountView, commune: number, call: CarrierCall): Promise<boolean> {
    const { api } = this.options;
    const query = `commune=${String(commune)}&express=false&delivery_type=${String(DELIVERY_TYPES.desk)}`;
    const { status, body } = await api.send(account, { method: 'GET', path: `stores/delivery_price/?${query}` }, call);
    if (status === HTTP_NOT_FOUND) return false;
    if (status === HTTP_OK && deliveryPrice.safeParse(carrierJsonOf(body)).success) return true;
    throw api.unreadable('places', status);
  }
}
