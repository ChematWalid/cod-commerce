import { LINE_PROBLEM_LIMITS, type LineProblem, type LineProblemReason, type SentCartLine } from '@cod/shared';
import type { PacksByVariant } from '../domain/ports/pack-options.port';
import type { PackLineAnswer, PackLineOutcome } from '../domain/ports/pricing-signals.port';

const OUTCOME_OF_REASON: Readonly<Record<LineProblemReason, PackLineOutcome>> = {
  'choice-needed': 'choice_needed',
  'pack-changed': 'pack_changed',
  'not-available': 'not_available',
  'sold-out': 'sold_out',
  'too-few-left': 'sold_out',
  'too-many-units': 'too_many_units',
  'too-many-products': 'too_many_products',
};

export interface AnsweredCart {
  readonly lines: readonly SentCartLine[];
  readonly packs: PacksByVariant;
  readonly problems: readonly LineProblem[];
}

export function packLineAnswersOf({ lines, packs, problems }: AnsweredCart): readonly PackLineAnswer[] {
  const tooLarge = problems.find(({ reason }) => reason in LINE_PROBLEM_LIMITS);
  return lines.flatMap(({ variantId, contents }, index) => {
    if (!contents && !packs.has(variantId)) return [];
    const own = problems.find((problem) => problem.variantId === variantId && (problem.line ?? index) === index);
    const problem = tooLarge ?? own;
    return [{ variantId, outcome: problem === undefined ? 'ok' : OUTCOME_OF_REASON[problem.reason] }];
  });
}
