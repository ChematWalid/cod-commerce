export interface ViewFigures {
  readonly key: string | null;
  readonly isOutside: boolean;
  readonly profit: number;
  readonly collected: number;
  readonly adCost: number | null;
  readonly isIncomplete: boolean;
  readonly delivered: number;
  readonly cameBack: number;
  readonly placed: number;
}

export const profitBeforeAdsOf = ({ profit, adCost }: Pick<ViewFigures, 'profit' | 'adCost'>): number =>
  profit + (adCost ?? 0);

export interface SplitFigures {
  readonly inside: readonly ViewFigures[];
  readonly outside: Pick<ViewFigures, 'profit' | 'adCost'>;
}

const NOTHING = { profit: 0, adCost: null };

export const splitOf = (figures: readonly ViewFigures[]): SplitFigures => ({
  inside: figures.filter(({ isOutside }) => !isOutside),
  outside: figures.find(({ isOutside }) => isOutside) ?? NOTHING,
});

/** The most each placed order may cost in ads before the product loses money; null while none was placed (D6427). */
export function breakEvenOf({ inside, outside }: SplitFigures): number | null {
  const placed = inside.reduce((sum, row) => sum + row.placed, 0);
  const beforeAds = [...inside, outside].reduce((sum, row) => sum + profitBeforeAdsOf(row), 0);
  return placed === 0 ? null : Math.floor(Math.max(beforeAds, 0) / placed);
}
