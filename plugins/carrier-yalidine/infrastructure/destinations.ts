import type { CarrierAccountView, CarrierCall, CarrierRejection, DeliveryType, ParcelInput } from '@cod/shared';
import type { z } from 'zod';
import { centerList, type CarrierWilaya, communeList, wilayaList } from '../domain/answers';
import { LIST_PAGE_SIZE, REFERENCE_TTL_MS } from '../domain/constants';
import { carrierWilayasOf, nameKey } from '../domain/place-match';
import type { Places } from '../domain/ports/places.port';
import type { YalidineSignals } from '../domain/ports/signals.port';
import type { YalidineApi } from './yalidine-api';

/** Where the carrier takes a parcel, in its own spelling, or why it cannot. */
export type Destination =
  | { readonly ok: true; readonly wilaya: string; readonly commune: string; readonly stopdeskId: number | null }
  | {
      readonly ok: false;
      readonly reason: Extract<CarrierRejection, 'provinceUnavailable' | 'townUnavailable'>;
    };

type Refused = Extract<Destination, { ok: false }>;

const NO_PROVINCE: Refused = { ok: false, reason: 'provinceUnavailable' };
const NO_TOWN: Refused = { ok: false, reason: 'townUnavailable' };

/** What {@link Destinations} works with. */
export interface DestinationsOptions {
  readonly system: string;
  readonly api: YalidineApi;
  readonly places: Places;
  readonly signals: YalidineSignals;
}

/**
 * Finds our wilayas and communes in the carrier's own lists, by name: it wants exact names, so its spelling is sent and
 * never ours. A name found nowhere, or twice, is refused and reported; no nearest one is ever guessed.
 */
export class Destinations {
  constructor(private readonly options: DestinationsOptions) {}

  /** The wilayas the carrier lists. */
  async wilayas(account: CarrierAccountView, call: CarrierCall): Promise<readonly CarrierWilaya[]> {
    return (await this.rows(account, 'wilayas/', wilayaList, call)).data;
  }

  /** The wilaya the account's parcels leave from, or null when the carrier does not list it. */
  async departureOf(account: CarrierAccountView, call: CarrierCall): Promise<CarrierWilaya | null> {
    const code = Number(account.config['departureWilaya']);
    return (await this.wilayas(account, call)).find(({ id }) => id === code) ?? null;
  }

  /** The names, and for a desk the centre of the buyer's own commune, to send for `recipient`. */
  async resolve(
    account: CarrierAccountView,
    { recipient, deliveryType }: { recipient: ParcelInput['recipient']; deliveryType: DeliveryType },
    call: CarrierCall,
  ): Promise<Destination> {
    const province = await this.options.places.provinceOf(recipient.wilayaCode);
    const town = province?.towns?.find(({ codeOns }) => codeOns === recipient.communeOns);
    if (town === undefined) return NO_TOWN;
    const served = (await this.wilayas(account, call)).filter((row) => row.is_deliverable);
    const [wilaya] = carrierWilayasOf(town).flatMap((id) => served.filter((row) => row.id === id));
    if (wilaya === undefined) return NO_PROVINCE;

    const key = nameKey(town.name);
    const { data } = await this.rows(account, `communes/?wilaya_id=${String(wilaya.id)}`, communeList, call);
    const [commune, ...others] = data.filter((row) => row.wilaya_id === wilaya.id && nameKey(row.name) === key);
    if (commune === undefined || others.length > 0) return this.unmatched();
    if (!commune.is_deliverable) return NO_TOWN;
    if (deliveryType === 'home') {
      return { ok: true, wilaya: wilaya.name, commune: commune.name, stopdeskId: null };
    }
    return this.deskOf(account, { wilaya, key }, call);
  }

  /** shortcut: the lowest numbered centre of the commune, until a parcel carries the buyer's choice of desk (D5407) */
  private async deskOf(
    account: CarrierAccountView,
    { wilaya, key }: { wilaya: CarrierWilaya; key: string },
    call: CarrierCall,
  ): Promise<Destination> {
    const { data } = await this.rows(account, `centers/?wilaya_id=${String(wilaya.id)}`, centerList, call);
    const [center] = data
      .filter((row) => nameKey(row.wilaya_name) === nameKey(wilaya.name) && nameKey(row.commune_name) === key)
      .sort((left, right) => left.center_id - right.center_id);
    if (center === undefined) return NO_TOWN;
    return { ok: true, wilaya: center.wilaya_name, commune: center.commune_name, stopdeskId: center.center_id };
  }

  private unmatched(): Destination {
    this.options.signals.problem({ system: this.options.system, operation: 'places', problem: 'place_unmatched' });
    return NO_TOWN;
  }

  private rows<T>(account: CarrierAccountView, path: string, schema: z.ZodType<T>, call: CarrierCall): Promise<T> {
    const paged = `${path}${path.includes('?') ? '&' : '?'}page_size=${String(LIST_PAGE_SIZE)}`;
    return this.options.api.remember(
      account,
      { path: paged, schema, ttlMs: REFERENCE_TTL_MS, operation: 'places' },
      call,
    );
  }
}
