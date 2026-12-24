import type { Snowflake, TenantScope } from '@cod/shared';
import { type CarrierRate, carrierRatesProblem, mergeCarrierPrices } from '../domain/carrier-prices';
import { InvalidCarrierRatesError } from '../domain/errors';
import type { FeeGroupHeader, FeeGroupSettings } from '../domain/fee-group';
import type { CarrierPriceSyncPort } from '../domain/ports/carrier-price-sync.port';
import type { OperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import type { FeeGroupPorts } from './fee-group-ports';

/** `skipped`: the carrier gave no usable price, and nothing was written; `unused`: no group names the account. */
export type CarrierSyncResult = 'synced' | 'skipped' | 'unused';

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
   * Merges the prices of the business's carrier account into every group that names it, in every store. The carrier is
   * asked once, and not at all when no group names the account.
   * @throws {InvalidCarrierRatesError} when the carrier's rates cannot be merged; nothing is written.
   */
  async syncAccount(
    ctx: OperationContext,
    { businessId }: TenantScope,
    carrierId: Snowflake,
  ): Promise<CarrierSyncResult> {
    const [first, ...others] = await this.ports.groups.namingCarrier(ctx, { businessId }, carrierId);
    if (first === undefined) return 'unused';
    const rates = await this.carrier.ratesFor(ctx, { businessId, storeId: first.storeId }, carrierId);
    if (rates === null || rates.length === 0) return 'skipped';
    await this.assertMergeable(rates);
    for (const { id, storeId } of [first, ...others]) {
      await this.merge(ctx, { businessId, storeId }, { id, carrierId }, rates);
    }
    return 'synced';
  }

  /** Whether a fee group of the business names the account, in any store (issue 622). */
  async isNamed(ctx: OperationContext, { businessId }: TenantScope, carrierId: Snowflake): Promise<boolean> {
    return (await this.ports.groups.namingCarrier(ctx, { businessId }, carrierId)).length > 0;
  }

  /** Writes `rates` into the group, unless it names another carrier or is gone by now. */
  private merge(
    ctx: OperationContext,
    scope: StoreScope,
    { id: groupId, carrierId }: Pick<FeeGroupHeader, 'id' | 'carrierId'>,
    rates: readonly CarrierRate[],
  ): Promise<void> {
    return this.ports.transaction.run(ctx, scope, async (tx) => {
      const locked = await this.ports.groups.lock(tx, scope, groupId);
      if (locked?.carrierId !== carrierId) return;
      const stored = await this.ports.groups.find(tx, scope, groupId);
      if (stored === undefined) return;
      // A write moves `updatedAt` and refuses the editors open on the group (issue 360), so only a moved price writes.
      const merged = mergeCarrierPrices(stored.rates, stored.communeRates, rates);
      if (merged.rates.length > 0) {
        await this.ports.groups.update(tx, scope, groupId, { settings: settingsOf(locked), rates: merged.rates });
      }
      if (merged.communeUpserts.length === 0) return;
      await this.ports.groups.writeCommuneRows(tx, scope, groupId, { upserts: merged.communeUpserts, removals: [] });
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
