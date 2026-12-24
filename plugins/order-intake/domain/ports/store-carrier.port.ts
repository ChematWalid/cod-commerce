import type { IntakeScope } from '../intake';
import type { OperationContext } from './operation-context.port';

/** The carrier account a store dispatches with by default (P5.S1). */
export interface StoreCarrierPort {
  /** The default carrier account of `scope`'s store, or null for none. */
  defaultOf(ctx: OperationContext, scope: IntakeScope): Promise<string | null>;
}
