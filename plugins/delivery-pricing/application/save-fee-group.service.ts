import { type DeliveryFeeGroupInput, isSnowflake, type Snowflake } from '@cod/shared';
import { withoutCarrierPrices } from '../domain/carrier-prices';
import { isEmptyCommuneChange } from '../domain/commune-rows';
import { DeliveryCarrierNotFoundError, DeliveryFeeGroupNotFoundError } from '../domain/errors';
import { type FeeGroupRecord, settingsOfGroup, type WilayaRateRow } from '../domain/fee-group';
import { wilayaRowsOf } from '../domain/override-rules';
import type { CarrierPriceSyncPort } from '../domain/ports/carrier-price-sync.port';
import type { OperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import type { FeeGroupPorts } from './fee-group-ports';
import { withLockedGroup } from './locked-group';
import { lockRoomForAnOption } from './pricing-option-room';

export class SaveFeeGroupService {
  constructor(
    private readonly ports: FeeGroupPorts,
    private readonly carriers: Pick<CarrierPriceSyncPort, 'holdsAccount'>,
  ) {}

  /**
   * Creates a group in the store; it is never the platform default.
   * @throws {DeliveryCarrierNotFoundError} for a carrier that is not a live account of the business.
   */
  async create(ctx: OperationContext, scope: StoreScope, input: DeliveryFeeGroupInput): Promise<FeeGroupRecord> {
    return this.ports.transaction.run(ctx, scope, async (tx) => {
      await lockRoomForAnOption(this.ports, tx, scope);
      const carrierId = await this.carrierOf(tx, scope, input.carrierId, null);
      const settings = settingsOfGroup({ ...input, carrierId });
      const rates = wilayaRowsOf(input.rates, await this.defaultRatesOf(tx, scope));
      const id = await this.ports.groups.insert(tx, scope, { ...settings, isPlatformDefault: false, rates });
      return this.reread(tx, scope, id);
    });
  }

  update(
    ctx: OperationContext,
    scope: StoreScope,
    rawId: string,
    input: DeliveryFeeGroupInput,
  ): Promise<FeeGroupRecord> {
    const target = { ports: this.ports, ctx, scope, rawId, expectedUpdatedAt: input.expectedUpdatedAt };
    return withLockedGroup(target, async (tx, group) => {
      const carrierId = await this.carrierOf(tx, scope, input.carrierId, group.carrierId);
      const isCarrierKept = carrierId === group.carrierId;
      const settings = settingsOfGroup({ ...input, carrierId });
      const rates = wilayaRowsOf(input.rates, isCarrierKept ? group.rates : []);
      await this.ports.groups.update(tx, scope, group.id, { settings, rates });
      if (!isCarrierKept) await this.dropCarrierPrices(tx, scope, group);
    });
  }

  private async dropCarrierPrices(tx: OperationContext, scope: StoreScope, group: FeeGroupRecord): Promise<void> {
    const change = withoutCarrierPrices(group.communeRates);
    if (isEmptyCommuneChange(change)) return;
    await this.ports.groups.writeCommuneRows(tx, scope, group.id, change);
  }

  private async defaultRatesOf(tx: OperationContext, scope: StoreScope): Promise<readonly WilayaRateRow[]> {
    const tableId = await this.ports.groups.platformDefaultId(tx, scope);
    return tableId === undefined ? [] : (await this.reread(tx, scope, tableId)).rates;
  }

  /** The carrier to store. Only a change is checked, so a group whose account was deleted since can still be saved. */
  private async carrierOf(
    tx: OperationContext,
    scope: StoreScope,
    wanted: string | null,
    stored: Snowflake | null,
  ): Promise<Snowflake | null> {
    if (wanted === stored) return stored;
    if (wanted === null) return null;
    if (!isSnowflake(wanted) || !(await this.carriers.holdsAccount(tx, scope, wanted))) {
      throw new DeliveryCarrierNotFoundError();
    }
    return wanted;
  }

  private async reread(ctx: OperationContext, scope: StoreScope, id: Snowflake): Promise<FeeGroupRecord> {
    const group = await this.ports.groups.find(ctx, scope, id);
    if (group === undefined) throw new DeliveryFeeGroupNotFoundError();
    return group;
  }
}
