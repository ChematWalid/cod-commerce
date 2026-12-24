import type { CarrierAccountView, CarrierCall, CarrierRejection, ParcelInput } from '@cod/shared';
import { type CarrierCommune, communeList, wilayaList } from '../domain/answers';
import { REFERENCE_TTL_MS } from '../domain/constants';
import type { ParcelRoute } from '../domain/parcel-payload';
import { carrierWilayasOf, nameKey } from '../domain/place-match';
import type { Places } from '../domain/ports/places.port';
import type { EcotrackSignals } from '../domain/ports/signals.port';
import type { EcotrackApi } from './ecotrack-api';

/** Where the carrier takes a parcel, in its own spelling, or why it cannot. */
export type Destination =
  | { readonly ok: true; readonly route: ParcelRoute }
  | { readonly ok: false; readonly reason: Extract<CarrierRejection, 'provinceUnavailable' | 'townUnavailable'> };

const NO_PROVINCE: Destination = { ok: false, reason: 'provinceUnavailable' };
const NO_TOWN: Destination = { ok: false, reason: 'townUnavailable' };

/** What {@link Destinations} works with. */
export interface DestinationsOptions {
  readonly system: string;
  readonly api: EcotrackApi;
  readonly places: Places;
  readonly signals: EcotrackSignals;
}

/**
 * Finds our communes in the carrier's own lists, by name: it wants exact names, so its spelling is sent and never ours.
 * A name found nowhere, or twice, is refused and reported; no nearest one is ever guessed.
 */
export class Destinations {
  constructor(private readonly options: DestinationsOptions) {}

  /** The carrier's commune for `recipient`; a desk parcel needs one with a stop desk. */
  async resolve(
    account: CarrierAccountView,
    { recipient, deliveryType }: Pick<ParcelInput, 'recipient' | 'deliveryType'>,
    call: CarrierCall,
  ): Promise<Destination> {
    const { api, places } = this.options;
    const province = await places.provinceOf(recipient.wilayaCode);
    const town = province?.towns?.find(({ codeOns }) => codeOns === recipient.communeOns);
    if (town === undefined) return NO_TOWN;
    const asked = { path: 'get/wilayas', schema: wilayaList, ttlMs: REFERENCE_TTL_MS, operation: 'places' } as const;
    const served = new Set((await api.remember(account, asked, call)).map(({ wilaya_id }) => wilaya_id));
    const wilayaId = carrierWilayasOf(town).find((id) => served.has(id));
    if (wilayaId === undefined) return NO_PROVINCE;

    const key = nameKey(town.name);
    const [commune, ...others] = (await this.communes(account, wilayaId, call)).filter(
      (row) => row.wilaya_id === wilayaId && nameKey(row.nom) === key,
    );
    if (commune === undefined || others.length > 0) return this.unmatched();
    if (!commune.is_active || (deliveryType === 'desk' && !commune.has_stop_desk)) return NO_TOWN;
    return { ok: true, route: { wilayaId, commune: commune.nom, postalCode: commune.code_postal } };
  }

  private communes(
    account: CarrierAccountView,
    wilayaId: number,
    call: CarrierCall,
  ): Promise<readonly CarrierCommune[]> {
    const path = `get/communes?wilaya_id=${String(wilayaId)}`;
    const asked = { path, schema: communeList, ttlMs: REFERENCE_TTL_MS, operation: 'places' } as const;
    return this.options.api.remember(account, asked, call);
  }

  private unmatched(): Destination {
    this.options.signals.problem({ system: this.options.system, operation: 'places', problem: 'place_unmatched' });
    return NO_TOWN;
  }
}
