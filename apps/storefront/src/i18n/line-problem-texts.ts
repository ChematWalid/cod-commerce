import {
  LINE_PROBLEM_LIMITS,
  LINE_PROBLEM_REASONS,
  type LineProblemReason,
  type MessageParams,
  type StorefrontLocale,
} from '@cod/shared';
import { t } from './messages';

export type LineProblemTexts = Readonly<Record<LineProblemReason, string>>;

const limitOf = (reason: LineProblemReason): MessageParams => {
  const max = LINE_PROBLEM_LIMITS[reason];
  return max === undefined ? {} : { max };
};

export const lineProblemTextsOf = (locale: StorefrontLocale): LineProblemTexts =>
  Object.fromEntries(
    LINE_PROBLEM_REASONS.map((reason) => [reason, t(locale, `checkout.lineProblem.${reason}`, limitOf(reason))]),
  ) as LineProblemTexts;
