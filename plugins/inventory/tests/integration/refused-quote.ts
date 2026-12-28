import type { LineProblem } from '@cod/shared';

export const refusedQuote = (variantId: string, reason: LineProblem['reason'] = 'sold-out') => ({
  available: false,
  quoteToken: null,
  lineProblems: [{ variantId, reason }],
});
