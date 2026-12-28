import type { CorrectedParcelEnd } from '@cod/shared';

export interface EndCorrection {
  readonly codOrderId: string;
  readonly storeId: string;
  readonly to: CorrectedParcelEnd;
}

export interface SettledCorrection extends EndCorrection {
  readonly endId: string;
  readonly reverseReturnIds: readonly string[];
  /** Null when the carrier corrected it. */
  readonly staff: { readonly actorId: number | null } | null;
}
