import type { Snowflake } from '@cod/shared';
import type { CarrierRate } from '../carrier-prices';
import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

/**
 * The prices a carrier bills a store (D3107, D3136): the carriers plugin answers them (D5116). `null`: there are none,
 * so a sync changes nothing. Empty: the carrier answered no usable price, and a sync changes nothing either.
 * `carrierId` is the fee group's carrier, `null` for a group without one (the platform default table).
 */
export interface CarrierPriceSyncPort {
  ratesFor(
    ctx: OperationContext,
    scope: StoreScope,
    carrierId: Snowflake | null,
  ): Promise<readonly CarrierRate[] | null>;
  /**
   * Whether `carrierId` is a live carrier account of the business (issue 622). A yes holds it locked until the
   * transaction of `ctx` ends, so a concurrent delete waits, and asks for the account's prices.
   */
  holdsAccount(ctx: OperationContext, scope: StoreScope, carrierId: Snowflake): Promise<boolean>;
}
