import {
  BUSINESS_TIME_ZONE,
  type ContradictedReturn,
  type CorrectedParcelEnd,
  type CorrectParcelEndInput,
  CORRECTED_PARCEL_ENDS,
  dayOf,
  type ParcelEndView,
  TRACKING_ERROR_CODES,
} from '@cod/shared';

/** The processed returns a correction would undo, and whether this member may agree to it. */
export interface Contradiction {
  readonly returns: readonly ContradictedReturn[];
  readonly mayReverse: boolean;
}

export function contradictionOf(code: string | undefined, body: unknown): Contradiction | null {
  if (code !== TRACKING_ERROR_CODES.RETURNS_CONTRADICTED) return null;
  const { returns = [], mayReverse = false } = body as Partial<Contradiction>;
  return { returns, mayReverse };
}

export interface CorrectionDraft {
  readonly to: CorrectedParcelEnd;
  readonly reason: string;
  readonly lostAt: string | undefined;
}

type Correctable = Pick<ParcelEndView, 'id' | 'end' | 'correction' | 'mayBeLost'>;

export const correctionsOffered = ({ end, mayBeLost }: Correctable): CorrectedParcelEnd[] =>
  CORRECTED_PARCEL_ENDS.filter((to) => to !== end && (to !== 'lost' || mayBeLost));

export const needsReason = ({ correction }: Correctable, to: CorrectedParcelEnd): boolean =>
  correction === 'with-reason' || to === 'lost';

/** The request, or null while something it needs is missing. */
export function correctionBodyOf(
  end: Correctable,
  { to, reason, lostAt }: CorrectionDraft,
  contradiction: Contradiction | null,
): CorrectParcelEndInput | null {
  const why = reason.trim();
  if (needsReason(end, to) && why === '') return null;
  if (to === 'lost' && lostAt === undefined) return null;
  return {
    endId: end.id,
    to,
    ...(needsReason(end, to) ? { reason: why } : {}),
    ...(to === 'lost' ? { lostAt } : {}),
    ...(contradiction === null ? {} : { reverseReturnIds: contradiction.returns.map(({ id }) => id) }),
  };
}

export const businessDayOf = (at: Date): string => dayOf(at, BUSINESS_TIME_ZONE);
