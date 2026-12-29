import type { StoreScope } from '../store-scope';

export const PACK_SAVE_OUTCOMES = ['saved', 'refused', 'failed'] as const;
export type PackSaveOutcome = (typeof PACK_SAVE_OUTCOMES)[number];

/** The pack signals (issue 551). No method throws for a failed recorder. */
export interface PackSignalsPort {
  saved(outcome: PackSaveOutcome): void;
  unavailable(scope: StoreScope, packProductId: string): void;
}
