import { LINE_PROBLEM_REASONS, type LineProblemReason, type StorefrontLocale } from '@cod/shared';
import { t } from './messages';

export type LineProblemTexts = Readonly<Record<LineProblemReason, string>>;

export const lineProblemTextsOf = (locale: StorefrontLocale): LineProblemTexts =>
  Object.fromEntries(
    LINE_PROBLEM_REASONS.map((reason) => [reason, t(locale, `checkout.lineProblem.${reason}`)]),
  ) as LineProblemTexts;
