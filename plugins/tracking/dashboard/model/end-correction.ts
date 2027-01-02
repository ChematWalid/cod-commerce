import {
  BUSINESS_TIME_ZONE,
  type ContradictedReturn,
  type CorrectedParcelEnd,
  type CorrectParcelEndInput,
  CORRECTED_PARCEL_ENDS,
  type CountedSince,
  dayOf,
  type ParcelEndView,
  TRACKING_ERROR_CODES,
  type UndoneStock,
  type UndoneStockMove,
} from '@cod/shared';

export interface Contradiction {
  readonly returns: readonly ContradictedReturn[];
  readonly mayReverse: boolean;
}

export function contradictionOf(code: string | undefined, body: unknown): Contradiction | null {
  if (code !== TRACKING_ERROR_CODES.RETURNS_CONTRADICTED) return null;
  const { returns = [], mayReverse = false } = body as Partial<Contradiction>;
  return { returns, mayReverse };
}

const MOVE_IDS: Readonly<Record<UndoneStockMove, string>> = {
  'off-shelf': 'tracking.undo-off-shelf',
  'back-on-shelf': 'tracking.undo-back-on-shelf',
  'off-damaged': 'tracking.undo-off-damaged',
  'no-longer-missing': 'tracking.undo-no-longer-missing',
  'no-longer-written-off': 'tracking.undo-no-longer-written-off',
};

const STAYS_IDS: Readonly<Record<CountedSince['bucket'], string>> = {
  shelf: 'tracking.undo-shelf-stays',
  damaged: 'tracking.undo-damaged-stays',
};

export interface UndoneLine {
  readonly messageId: string;
  readonly name: string;
  readonly count?: number;
}

export const undoneLinesOf = (returns: readonly UndoneStock[]): UndoneLine[] =>
  returns.flatMap(({ moves, countedSince }) => [
    ...moves.map(({ name, move, quantity }) => ({ messageId: MOVE_IDS[move], name, count: quantity })),
    ...countedSince.map(({ name, bucket }) => ({ messageId: STAYS_IDS[bucket], name })),
  ]);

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
