import { createHash } from 'node:crypto';
import type { AdapterSignals, CarrierApi, CarrierPlaces } from '@cod/plugin-carriers';
import type { CarrierAccountView, CarrierCall, CarrierRejection, ParcelInput } from '@cod/shared';
import { hubList, type Territory, territoryPage } from '../domain/answers';
import { LIST_MAX_PAGES, LIST_PAGE_SIZE, PLACE_LISTS_MAX, REFERENCE_TTL_MS } from '../domain/constants';
import { TerritoryIndex } from '../domain/territories';

/** Where the carrier takes a parcel, by its own ids, or why it cannot. */
export type Destination =
  | { readonly ok: true; readonly wilayaId: string; readonly communeId: string; readonly hubId: string | null }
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
  readonly api: CarrierApi;
  readonly places: CarrierPlaces;
  readonly signals: AdapterSignals;
}

/**
 * Finds our wilayas, by number, and communes, by name, in the carrier's own list. A name found nowhere, or twice, is
 * refused and reported; no nearest one is ever guessed.
 */
export class Destinations {
  /** By account and login, so no account sees another's; only whole lists get here. */
  private readonly kept = new Map<string, { readonly index: TerritoryIndex; readonly until: number }>();

  constructor(private readonly options: DestinationsOptions) {}

  /**
   * Every wilaya and commune the carrier lists, kept for a while.
   *
   * @throws {CarrierNoAnswerError}, reported, when its pages do not add up to the whole list; that one is not kept.
   */
  async territories(account: CarrierAccountView, call: CarrierCall): Promise<TerritoryIndex> {
    const login = createHash('sha256').update(JSON.stringify(account.credentials)).digest('hex');
    const key = `${account.accountId}:${login}`;
    const kept = this.kept.get(key);
    if (kept !== undefined && kept.until > Date.now()) return kept.index;
    const index = await this.readTerritories(account, call);
    this.kept.delete(key);
    this.kept.set(key, { index, until: Date.now() + REFERENCE_TTL_MS });
    const [oldest] = this.kept.keys();
    if (this.kept.size > PLACE_LISTS_MAX && oldest !== undefined) this.kept.delete(oldest);
    return index;
  }

  private async readTerritories(account: CarrierAccountView, call: CarrierCall): Promise<TerritoryIndex> {
    const { api } = this.options;
    const found = new Map<string, Territory>();
    for (let pageNumber = 1; pageNumber <= LIST_MAX_PAGES; pageNumber += 1) {
      const body = { pageNumber, pageSize: LIST_PAGE_SIZE, orderBy: ['code asc', 'name asc'] };
      const asked = { method: 'POST', path: 'territories/search', body, schema: territoryPage } as const;
      const page = await api.ask(account, { ...asked, operation: 'places' }, call);
      for (const territory of page.items) found.set(territory.id, territory);
      if (page.hasNext) continue;
      if (found.size === page.totalCount) return new TerritoryIndex([...found.values()]);
      break;
    }
    throw api.unreadable('places');
  }

  /** The ids, and for a desk the one of the buyer's own commune, to send for `parcel`. */
  async resolve(
    account: CarrierAccountView,
    { recipient, deliveryType }: Pick<ParcelInput, 'recipient' | 'deliveryType'>,
    call: CarrierCall,
  ): Promise<Destination> {
    const { places, signals, system } = this.options;
    const province = await places.provinceOf(recipient.wilayaCode);
    const town = province?.towns?.find(({ codeOns }) => codeOns === recipient.communeOns);
    if (town === undefined) return NO_TOWN;
    const territories = await this.territories(account, call);
    const wilaya = territories.wilayaOf(town);
    if (wilaya === undefined) return NO_PROVINCE;
    const commune = territories.communeOf(wilaya, town);
    if (commune === undefined) {
      signals.problem({ system, operation: 'places', problem: 'place_unmatched' });
      return NO_TOWN;
    }
    const place = { ok: true, wilayaId: wilaya.id, communeId: commune.id } as const;
    if (deliveryType === 'home')
      return commune.delivery?.hasHomeDelivery === false ? NO_TOWN : { ...place, hubId: null };
    const hubId = await this.deskOf(account, commune, call);
    return hubId === null ? NO_TOWN : { ...place, hubId };
  }

  /** shortcut: the first desk of the commune by id, until a parcel carries the buyer's choice of desk (D5407) */
  private async deskOf(account: CarrierAccountView, commune: Territory, call: CarrierCall): Promise<string | null> {
    const body = { pageNumber: 1, pageSize: LIST_PAGE_SIZE };
    const asked = { method: 'POST', path: 'hubs/search', body, schema: hubList, operation: 'places' } as const;
    const { items } = await this.options.api.remember(account, { ...asked, ttlMs: REFERENCE_TTL_MS }, call);
    const [id] = items
      .filter((hub) => hub.isPickupPoint && hub.address?.districtTerritoryId === commune.id)
      .map((hub) => hub.id)
      .sort();
    return id ?? null;
  }
}
