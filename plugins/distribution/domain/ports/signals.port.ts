import type { AssignmentHow, AssignmentMode, AssignmentReason } from '@cod/shared';
import type { MemberSkipReason } from '../constants';

/** What distribution reports of its picks (D4420): closed codes only, never a buyer's details. */
export interface DistributionSignals {
  assigned(event: {
    readonly how: AssignmentHow;
    readonly reason: AssignmentReason;
    readonly mode: AssignmentMode;
  }): void;
  /** An automatic pick found no eligible member; `skips` holds why each member was passed over. */
  unassignedLeft(event: { readonly mode: AssignmentMode; readonly skips: readonly MemberSkipReason[] }): void;
}

/** What a manual assign reports (D4416): an order it could not write, by id and the error's name, never its message. */
export interface ManualAssignSignals {
  assignFailed(event: { readonly orderId: string; readonly error: string }): void;
}
