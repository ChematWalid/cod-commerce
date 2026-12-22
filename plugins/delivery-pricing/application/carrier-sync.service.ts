import type { Snowflake, TenantScope } from '@cod/shared';
import { type CarrierRate, carrierRatesProblem, mergeCarrierPrices } from '../domain/carrier-prices';
import { DeliveryFeeGroupNotFoundError, InvalidCarrierRatesError } from '../domain/errors';
import type { FeeGroupHeader, FeeGroupSettings } from '../domain/fee-group';
import type { CarrierPriceSyncPort } from '../domain/ports/carrier-price-sync.port';
import type { OperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import type { FeeGroupPorts } from './fee-group-ports';

/** `synced` when the carrier's bases were written; `skipped` when it had none or the group's carrier changed meanwhile. */
export type CarrierSyncResult = 'synced' | 'skipped';

const settingsOf = (group: FeeGroupHeader): FeeGroupSettings => ({
  name: group.name,
  carrierId: group.carrierId,
  chargeOverweight: group.chargeOverweight,
  overweightAllowanceKg: group.overweightAllowanceKg,
  overweightRate: group.overweightRate,
});

/**
 * Carrier price sync (D3107, D3136): writes a carrier's prices into a fee group's `base*` at wilaya and commune level,
 * keeping every merchant override and switch. The carriers plugin runs it in the worker (P5.S4).
 */
export class CarrierSyncService {
  constructor(
    private readonly ports: FeeGroupPorts,
    private readonly carrier: CarrierPriceSyncPort,
  ) {}

  /**
   * Merges the carrier's current prices into the store's group `groupId`. The carrier is asked outside the
   * transaction (a carrier call must not hold the group lock); the write then runs under the group's `FOR UPDATE`.
   * @throws {DeliveryFeeGroupNotFoundError} for a group of another business or store, before the carrier is asked.
   * @throws {InvalidCarrierRatesError} when the carrier's rates cannot be merged; nothing is written.
   */
  async syncDefaults(ctx: OperationContext, scope: StoreScope, groupId: Snowflake): Promise<CarrierSyncResult> {
    const group = await this.ports.groups.find(ctx, scope, groupId);
    if (group === undefined) throw new DeliveryFeeGroupNotFoundError();
    const rates = await this.carrier.ratesFor(ctx, scope, group.carrierId);
    if (rates === null) return 'skipped';
    await this.assertMergeable(rates);
    return this.merge(ctx, scope, group, rates);
  }

  /**
   * Merges the prices of the business's carrier account into every group that names it, in every store. The carrier is
   * asked once, and not at all when no group names the account (`unused`).
   * @throws {InvalidCarrierRatesError} when the carrier's rates cannot be merged; nothing is written.
   */
  async syncAccount(
    ctx: OperationContext,
    { businessId }: TenantScope,
    carrierId: Snowflake,
  ): Promise<CarrierSyncResult | 'unused'> {
    const [first, ...others] = await this.ports.groups.namingCarrier(ctx, { businessId }, carrierId);
    if (first === undefined) return 'unused';
    const rates = await this.carrier.ratesFor(ctx, { businessId, storeId: first.storeId }, carrierId);
    if (rates === null) return 'skipped';
    await this.assertMergeable(rates);
    for (const { id, storeId } of [first, ...others]) {
      await this.merge(ctx, { businessId, storeId }, { id, carrierId }, rates);
    }
    return 'synced';
  }

  /** Writes `rates` into the group, unless it names another carrier or is gone by now. */
  private merge(
    ctx: OperationContext,
    scope: StoreScope,
    { id: groupId, carrierId }: Pick<FeeGroupHeader, 'id' | 'carrierId'>,
    rates: readonly CarrierRate[],
  ): Promise<CarrierSyncResult> {
    return this.ports.transaction.run(ctx, scope, async (tx) => {
      const locked = await this.ports.groups.lock(tx, scope, groupId);
      if (locked?.carrierId !== carrierId) return 'skipped';
      const stored = await this.ports.groups.find(tx, scope, groupId);
      if (stored === undefined) return 'skipped';
      const merged = mergeCarrierPrices(stored.rates, stored.communeRates, rates);
      await this.ports.groups.update(tx, scope, groupId, { settings: settingsOf(locked), rates: merged.rates });
      await this.ports.groups.writeCommuneRows(tx, scope, groupId, { upserts: merged.communeUpserts, removals: [] });
      return 'synced';
    });
  }

  /** Refuses rates with a bad value or a commune that is not one of its wilaya's (geo's town directory). */
  private async assertMergeable(rates: readonly CarrierRate[]): Promise<void> {
    const problem = carrierRatesProblem(rates);
    if (problem !== null) throw new InvalidCarrierRatesError(problem);
    const provinces = [...new Set(rates.filter((rate) => rate.codeOns !== null).map((rate) => rate.provinceCode))];
    for (const provinceCode of provinces) {
      const towns = new Set(await this.ports.towns.townsOf(provinceCode));
      const outside = rates.some(
        (rate) => rate.provinceCode === provinceCode && rate.codeOns !== null && !towns.has(rate.codeOns),
      );
      if (outside) throw new InvalidCarrierRatesError('commune outside its wilaya');
    }
  }
}
