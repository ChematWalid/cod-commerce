import type { StudyResults } from './calculate';
import type { StudyInputs } from './study';

/** The `/simulations` REST contracts (P6.S5). */
export const SIMULATION_ROUTES = {
  list: '/simulations',
  defaults: '/simulations/defaults',
  one: '/simulations/:id',
  duplicate: '/simulations/:id/duplicate',
} as const;

export const SIMULATION_ERROR_CODES = {
  INVALID_INPUT: 'simulation.invalid-input',
  NOT_FOUND: 'simulation.not-found',
  FULL: 'simulation.full',
  KEY_REQUIRED: 'simulation.idempotency-key-required',
  KEY_REUSED: 'simulation.idempotency-key-reused',
} as const;

export interface StudyView {
  readonly id: string;
  readonly name: string;
  readonly inputs: StudyInputs;
  readonly outputs: StudyResults;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** What a new study starts with; `usdRate` is null until the business has saved a study (D6505). */
export interface StudyDefaults {
  readonly returnFee: number;
  readonly codFee: number;
  readonly usdRate: number | null;
}
