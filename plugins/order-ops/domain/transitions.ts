import { type CodOrderState, isLegalTransition } from '@cod/shared';
import { IllegalTransitionError } from './errors';

/** What asking an order to reach a state does: move it, or nothing because it is already there. */
export type TransitionStep = 'move' | 'already-there';

/**
 * Checks a requested move against the shared transition table (ADR 0009 §1). Asking for the state the order holds is
 * a no-op, so a double-clicked confirm is not an error.
 *
 * @throws {IllegalTransitionError} when the table has no `from → to` move.
 */
export function transitionStep(from: CodOrderState, to: CodOrderState): TransitionStep {
  if (from === to) return 'already-there';
  if (!isLegalTransition(from, to)) throw new IllegalTransitionError(from, to);
  return 'move';
}
