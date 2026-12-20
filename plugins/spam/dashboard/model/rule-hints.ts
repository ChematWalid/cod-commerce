import { SPAM_ERROR_CODES, SPAM_RULE_HINTS, type SpamRuleBacktestView, type SpamRuleHint } from '@cod/shared';
import { errorMessageIdOf, SpamApiError } from './errors';

/** The catalogue id of a hint's text; the server sends the code and numbers, never prose (D4606). */
export const hintMessageIdOf = (code: SpamRuleHint['code']): string => `spam.rule.hint.${code}`;

/** Every hint's catalogue id, for the scan that cannot see ids built from a code (D89). */
export const HINT_MESSAGE_IDS: readonly string[] = Object.values(SPAM_RULE_HINTS).map(hintMessageIdOf);

/** The numbers a hint's text names; a hint without any takes none. */
export const hintValuesOf = (hint: SpamRuleHint): Readonly<Record<string, number>> => hint.params ?? {};

/** What a failed check says: a draft the server refuses is "finish the rule first"; anything else as elsewhere. */
export const checkErrorMessageIdOf = (error: unknown): string =>
  error instanceof SpamApiError && error.code === SPAM_ERROR_CODES.INVALID_INPUT
    ? 'spam.rule.hints-incomplete'
    : errorMessageIdOf(error);

const PERCENT = 100;

/** A share (0 to 1) as the whole percent the text shows. */
export const percentOf = (share: number): number => Math.round(share * PERCENT);

/** A catalogue id and the values its text takes. */
export interface HintsMessage {
  readonly id: string;
  readonly values: Readonly<Record<string, number>>;
}

/** The result line: how many orders matched, or only how many were checked when the server hid a few (D4614). */
export const resultMessageOf = ({ matched, sampleSize }: SpamRuleBacktestView): HintsMessage =>
  matched === null
    ? { id: 'spam.rule.hints-result-hidden', values: { sampleSize } }
    : { id: 'spam.rule.hints-result', values: { matched, sampleSize } };
