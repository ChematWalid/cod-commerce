import type { IntakeResult } from '../intake';

/** The submit path's span, counter and duration histogram (P4 phase-end S1, #507). */
export interface IntakeSubmitMeter {
  /** Runs `work` in the submit span; its answer or throw is counted once with its duration, then returned or rethrown. */
  measure(work: () => Promise<IntakeResult>): Promise<IntakeResult>;
}

/** Injection token of the {@link IntakeSubmitMeter}. */
export const INTAKE_SUBMIT_METER = Symbol('INTAKE_SUBMIT_METER');
