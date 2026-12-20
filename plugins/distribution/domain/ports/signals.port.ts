import type { AssignmentHow, AssignmentMode, AssignmentReason, AssignOutcome } from '@cod/shared';
import type { MemberSkipReason } from '../constants';

/** What distribution reports of its picks (D4420): closed codes only, never a buyer's details. */
export interface DistributionSignals {
  /** An order was handed to a member; `skips` holds why each other member was passed over, `seconds` order placed to now. */
  assigned(event: {
    readonly how: AssignmentHow;
    readonly reason: AssignmentReason;
    readonly mode: AssignmentMode;
    readonly skips: readonly MemberSkipReason[];
    readonly seconds: number;
  }): void;
  /** An automatic pick found no eligible member; `skips` holds why each member was passed over. */
  unassignedLeft(event: { readonly mode: AssignmentMode; readonly skips: readonly MemberSkipReason[] }): void;
  /** A placed order was skipped because the business's stored settings no longer parse. */
  settingsInvalid(): void;
  /** Runs one automatic pick inside a span. */
  picking<T>(work: () => Promise<T>): Promise<T>;
}

/** What a manual assign reports (D4416): codes, and for a failure the order id and the error's name, never its message. */
export interface ManualAssignSignals {
  /** One order of a request ended `outcome`; `reason` is what an `assigned` one was recorded as. */
  itemEnded(event: { readonly outcome: AssignOutcome; readonly reason: 'manual' | 'unassigned' }): void;
  assignFailed(event: { readonly orderId: string; readonly error: string }): void;
  /** Runs one assign request inside a span. */
  assigning<T>(work: () => Promise<T>): Promise<T>;
}
