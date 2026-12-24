import { type DeliveryFeeGroupInput, isSnowflake, type Snowflake } from '@cod/shared';
import { DeliveryCarrierNotFoundError, DeliveryFeeGroupNotFoundError } from '../domain/errors';
import { type FeeGroupRecord, settingsOfGroup } from '../domain/fee-group';
import { groupIdOf } from '../domain/group-id';
import { wilayaRowsOf } from '../domain/override-rules';
import type { CarrierPriceSyncPort } from '../domain/ports/carrier-price-sync.port';
import type { OperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import type { FeeGroupPorts } from './fee-group-ports';
import { assertCurrent } from './locked-group';

/**
 * Creates and edits the active store's fee groups (one rate per wilaya, checked by the input schema). A merchant price
 * is stored as an override of its wilaya base only where it differs (D3107): a new group's bases are the platform
 * defaults (D3124), an edited group keeps its own. The commune rows are never touched here. A group may name one of
 * the business's own carrier accounts (issue 622).
 */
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
    const rates = wilayaRowsOf(input.rates, []);
    return this.ports.transaction.run(ctx, scope, async (tx) => {
      const carrierId = await this.carrierOf(tx, scope, input.carrierId, null);
      const settings = settingsOfGroup({ ...input, carrierId });
      const id = await this.ports.groups.insert(tx, scope, { ...settings, isPlatformDefault: false, rates });
      return this.reread(tx, scope, id);
    });
  }

  /**
   * Replaces the settings and wilaya rows of the store's group `rawId`, locked for the edit.
   * @throws {DeliveryFeeGroupNotFoundError} for an unknown, foreign, other-store or malformed id, checked first.
   * @throws {StaleFeeGroupError} when the group was written since `input.expectedUpdatedAt`; nothing is written.
   * @throws {DeliveryCarrierNotFoundError} for a new carrier that is not a live account of the business.
   */
  async update(
    ctx: OperationContext,
    scope: StoreScope,
    rawId: string,
    input: DeliveryFeeGroupInput,
  ): Promise<FeeGroupRecord> {
    const id = groupIdOf(rawId);
    if (id === undefined) throw new DeliveryFeeGroupNotFoundError();
    return this.ports.transaction.run(ctx, scope, async (tx) => {
      const locked = await this.ports.groups.lock(tx, scope, id);
      if (locked === undefined) throw new DeliveryFeeGroupNotFoundError();
      assertCurrent(locked, input.expectedUpdatedAt);
      const carrierId = await this.carrierOf(tx, scope, input.carrierId, locked.carrierId);
      const settings = settingsOfGroup({ ...input, carrierId });
      const stored = await this.reread(tx, scope, id);
      const rates = wilayaRowsOf(input.rates, stored.rates);
      await this.ports.groups.update(tx, scope, id, { settings, rates });
      return this.reread(tx, scope, id);
    });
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
