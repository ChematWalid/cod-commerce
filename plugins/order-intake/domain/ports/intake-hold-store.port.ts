import type { NewIntakeHold } from '../intake-hold-record';
import type { OperationContext } from './operation-context.port';

/** Writes held intakes (D3411); every call joins `ctx`'s transaction. */
export interface IntakeHoldStore {
  /**
   * Inserts the hold, its stored answer completed with the new id; answers that id.
   *
   * @throws QuoteClaimConflictError when a concurrent intake claimed the same quote hash first.
   */
  insert(ctx: OperationContext, hold: NewIntakeHold): Promise<string>;
}
