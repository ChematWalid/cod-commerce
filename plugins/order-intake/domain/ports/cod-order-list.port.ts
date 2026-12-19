import type { CodOrderListEntry, CodOrderListQuery } from '../cod-order-list';
import type { OperationContext } from './operation-context.port';

/** Reads pages of the `cod_order` read model for merchants (ADR 0009 §9, D3419); never Vendure's `Order` table. */
export interface CodOrderListPort {
  /**
   * Up to `query.limit` rows of the business, newest first by `(createdAt, id)`, each with its keyset position. With
   * `before`, the `limit` rows nearest above that position, still newest first.
   */
  list(ctx: OperationContext, query: CodOrderListQuery): Promise<readonly CodOrderListEntry[]>;
  /** How many rows the query's scope and filter find, counted no further than `query.limit`; cursors are ignored. */
  countUpTo(ctx: OperationContext, query: CodOrderListQuery): Promise<number>;
}
