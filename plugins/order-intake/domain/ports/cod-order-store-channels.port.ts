import type { CodOrderStoreChannel } from '../cod-order-reach';
import type { OperationContext } from './operation-context.port';

/** Maps a business's stores onto their Vendure channels, so the order list can decide its reach store by store. */
export interface CodOrderStoreChannelsPort {
  /** Every store of the business, whatever its status, with its channel. */
  storeChannelsOf(ctx: OperationContext, businessId: string): Promise<readonly CodOrderStoreChannel[]>;
}
