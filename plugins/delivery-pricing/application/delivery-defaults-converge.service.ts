import { type Snowflake, type StoreId, WILAYA_CODES, type WilayaCode } from '@cod/shared';
import { CONVERGE_PAGE_SIZE } from '../domain/constants';
import { type DeliveryDefaultsConvergeFailure, DeliveryDefaultsConvergeFailedError } from '../domain/errors';
import { isEmptyCommuneChange } from '../domain/commune-rows';
import { settingsOfGroup } from '../domain/fee-group';
import { missingWilayaRows, movedTownRows } from '../domain/places';
import type { OperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import { DefaultTableService } from './default-table.service';
import type { FeeGroupPorts } from './fee-group-ports';
import { provinceOfTowns } from './town-provinces';

/** What one run did: the active stores it read, those it linked to their default table, the options it corrected. */
export interface DeliveryDefaultsConvergeReport {
  readonly stores: number;
  readonly linked: number;
  readonly corrected: number;
}

type Converged = Omit<DeliveryDefaultsConvergeReport, 'stores'>;
type TownProvinces = ReadonlyMap<number, WilayaCode>;

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : 'unknown error');

/**
 * Links each store to its "Platform default prices" table (D3111, D3112): a new store from tenancy's creation hook,
 * existing stores from the migrate converge, which also repairs a default id the store does not own (a dangling id
 * stored before #230).
 */
export class DeliveryDefaultsConvergeService {
  private readonly defaultTable: DefaultTableService;

  constructor(private readonly ports: FeeGroupPorts) {
    this.defaultTable = new DefaultTableService(ports);
  }

  /** Creates the store's default table when it has none and makes it the store's default; answers its id. */
  linkStore(ctx: OperationContext, scope: StoreScope): Promise<Snowflake> {
    return this.ports.transaction.run(ctx, scope, async (tx) => {
      const groupId = await this.defaultTable.ensureFor(tx, scope);
      await this.ports.storeDefaults.linkDefaultGroup(tx, scope, groupId);
      return groupId;
    });
  }

  /**
   * Converges every active store, one transaction each, and is idempotent: its default table, then the places of each
   * of its options, which follow the wilayas and communes of today. A store that fails is collected and the
   * others still converge.
   *
   * @throws {@link DeliveryDefaultsConvergeFailedError} once every store was tried, when any failed.
   */
  async convergeAll(ctx: OperationContext): Promise<DeliveryDefaultsConvergeReport> {
    const failures: DeliveryDefaultsConvergeFailure[] = [];
    let stores = 0;
    let linked = 0;
    let corrected = 0;
    let afterStoreId: StoreId | undefined;
    const provinceOfTown = await provinceOfTowns(this.ports.towns, WILAYA_CODES);
    for (;;) {
      const page = await this.ports.storeDefaults.activeStores(ctx, afterStoreId, CONVERGE_PAGE_SIZE);
      stores += page.length;
      for (const scope of page) {
        try {
          const store = await this.convergeStore(ctx, scope, provinceOfTown);
          linked += store.linked;
          corrected += store.corrected;
        } catch (error: unknown) {
          failures.push({ businessId: scope.businessId, storeId: scope.storeId, reason: reasonOf(error) });
        }
      }
      const last = page.at(-1);
      if (last === undefined) break;
      afterStoreId = last.storeId;
    }
    if (failures.length > 0) throw new DeliveryDefaultsConvergeFailedError(stores, failures);
    return { stores, linked, corrected };
  }

  /**
   * Answers whether the store had to be linked: its default was missing or not one of its own groups. The default is
   * re-read under the store row's lock, not taken from the page, so a group the merchant linked meanwhile is kept.
   */
  private async linkIfMissing(tx: OperationContext, scope: StoreScope): Promise<boolean> {
    const defaultGroupId = await this.ports.storeDefaults.lockedDefaultGroupOf(tx, scope);
    if (defaultGroupId !== null && (await this.ports.groups.share(tx, scope, defaultGroupId))) return false;
    await this.linkStore(tx, scope);
    return true;
  }

  private convergeStore(ctx: OperationContext, scope: StoreScope, provinceOfTown: TownProvinces): Promise<Converged> {
    return this.ports.transaction.run(ctx, scope, async (tx) => {
      const linked = (await this.linkIfMissing(tx, scope)) ? 1 : 0;
      const take = await this.ports.groups.count(tx, scope);
      const { items } = await this.ports.groups.list(tx, scope, { skip: 0, take });
      let corrected = 0;
      for (const { id } of items) {
        if (await this.correctPlaces(tx, scope, id, provinceOfTown)) corrected += 1;
      }
      if (linked + corrected > 0) await this.ports.news.pricesChanged(tx, scope);
      return { linked, corrected };
    });
  }

  private async correctPlaces(
    tx: OperationContext,
    scope: StoreScope,
    id: Snowflake,
    provinceOfTown: TownProvinces,
  ): Promise<boolean> {
    const { groups } = this.ports;
    await groups.lock(tx, scope, id);
    const group = await groups.find(tx, scope, id);
    if (group === undefined) return false;
    const rates = missingWilayaRows(group.rates);
    const towns = movedTownRows(group.communeRates, provinceOfTown);
    if (rates.length > 0) await groups.update(tx, scope, id, { settings: settingsOfGroup(group), rates });
    if (!isEmptyCommuneChange(towns)) await groups.writeCommuneRows(tx, scope, id, towns);
    return rates.length > 0 || !isEmptyCommuneChange(towns);
  }
}
