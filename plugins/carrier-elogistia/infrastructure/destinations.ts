import type { AdapterSignals, CarrierApi, CarrierPlaces } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  type CarrierCall,
  type CarrierRejection,
  carrierWilayasOf,
  nameKey,
  type ParcelInput,
} from '@cod/shared';
import type { z } from 'zod';
import { communeList, deskList, feeList, type WilayaFee } from '../domain/answers';
import { REFERENCE_TTL_MS, SYSTEM } from '../domain/constants';
import type { ParcelDestination } from '../domain/parcel-params';
import { signedPathOf } from './signed-path';

/** Where the carrier takes a parcel, in its own spelling, or why it cannot. */
export type Destination =
  | { readonly ok: true; readonly to: ParcelDestination }
  | { readonly ok: false; readonly reason: Extract<CarrierRejection, 'provinceUnavailable' | 'townUnavailable'> };

const NO_PROVINCE: Destination = { ok: false, reason: 'provinceUnavailable' };
const NO_TOWN: Destination = { ok: false, reason: 'townUnavailable' };

/** What {@link Destinations} works with. */
export interface DestinationsOptions {
  readonly api: CarrierApi;
  readonly places: CarrierPlaces;
  readonly signals: AdapterSignals;
}

/** The path of the communes of one wilaya. */
export const communesPath = (account: CarrierAccountView, wilaya: number): string =>
  signedPathOf(account, 'getMunicipalities', { wilaya: String(wilaya) });

/** Finds our places in the carrier's own lists, by name; a name found nowhere, or twice, is refused, never guessed. */
export class Destinations {
  constructor(private readonly options: DestinationsOptions) {}

  /** The wilayas the carrier serves, with their prices. */
  async fees(account: CarrierAccountView, call: CarrierCall): Promise<readonly WilayaFee[]> {
    return (await this.rows(account, signedPathOf(account, 'getShippingCost'), feeList, call)).body;
  }

  /** Where to send a parcel: a commune of a new wilaya goes under the first of its wilayas the carrier serves. */
  async resolve(
    account: CarrierAccountView,
    { recipient, deliveryType }: Pick<ParcelInput, 'recipient' | 'deliveryType'>,
    call: CarrierCall,
  ): Promise<Destination> {
    const province = await this.options.places.provinceOf(recipient.wilayaCode);
    const town = province?.towns?.find(({ codeOns }) => codeOns === recipient.communeOns);
    if (town === undefined) return NO_TOWN;
    const served = new Set((await this.fees(account, call)).map(({ wilayaID }) => wilayaID));
    const wilaya = carrierWilayasOf(town).find((id) => served.has(id));
    if (wilaya === undefined) return NO_PROVINCE;

    const key = nameKey(town.name);
    const { body } = await this.rows(account, communesPath(account, wilaya), communeList, call);
    const [commune, ...others] = body.filter((row) => row.wilaya === wilaya && nameKey(row.name) === key);
    if (commune === undefined || others.length > 0) {
      this.options.signals.problem({ system: SYSTEM, operation: 'places', problem: 'place_unmatched' });
      return NO_TOWN;
    }
    if (deliveryType === 'desk' && !(await this.hasDesk(account, { wilaya, key }, call))) return NO_TOWN;
    return { ok: true, to: { wilaya, commune: commune.name } };
  }

  /** The carrier takes a commune and no desk id, so all we can know is that it has a desk there. */
  private async hasDesk(
    account: CarrierAccountView,
    { wilaya, key }: { readonly wilaya: number; readonly key: string },
    call: CarrierCall,
  ): Promise<boolean> {
    const { body } = await this.rows(account, signedPathOf(account, 'getAgences'), deskList, call);
    return body.some((desk) => desk['Code wilaya'] === wilaya && nameKey(desk.Commune) === key);
  }

  private rows<T>(account: CarrierAccountView, path: string, schema: z.ZodType<T>, call: CarrierCall): Promise<T> {
    return this.options.api.remember(account, { path, schema, ttlMs: REFERENCE_TTL_MS, operation: 'places' }, call);
  }
}
