import { SPAM_ERROR_CODES, SPAM_RULE_HINTS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DYNAMIC_MESSAGE_IDS } from '../../dashboard/i18n/dynamic-ids';
import { SpamApiError } from '../../dashboard/model/errors';
import {
  checkErrorMessageIdOf,
  HINT_MESSAGE_IDS,
  hintMessageIdOf,
  hintValuesOf,
  percentOf,
  resultMessageOf,
} from '../../dashboard/model/rule-hints';

describe('rule hint messages', () => {
  it('names one catalogue id per hint code the server can send, all reached by the id scan', () => {
    // Act
    const ids = Object.values(SPAM_RULE_HINTS).map(hintMessageIdOf);

    // Assert
    expect(ids).toEqual(HINT_MESSAGE_IDS);
    expect(ids).toContain('spam.rule.hint.mostly-kept');
    for (const id of ids) expect(DYNAMIC_MESSAGE_IDS).toContain(id);
  });

  it('hands a hint its numbers, and none when it has none', () => {
    expect(hintValuesOf({ code: SPAM_RULE_HINTS.TOO_BROAD, params: { percent: 40 } })).toEqual({ percent: 40 });
    expect(hintValuesOf({ code: SPAM_RULE_HINTS.NONE_MATCHED })).toEqual({});
  });

  it('rounds a share to a whole percent', () => {
    expect(percentOf(24 / 27)).toBe(89);
  });

  it('says "finish the rule" for a draft the server refuses, and the usual words for any other failure', () => {
    expect(checkErrorMessageIdOf(new SpamApiError(400, SPAM_ERROR_CODES.INVALID_INPUT, undefined))).toBe(
      'spam.rule.hints-incomplete',
    );
    expect(checkErrorMessageIdOf(new SpamApiError(403, SPAM_ERROR_CODES.STORE_FORBIDDEN, undefined))).toBe(
      'spam.error-forbidden',
    );
    expect(checkErrorMessageIdOf(new Error('network'))).toBe('spam.error-generic');
  });

  it('says how many orders matched, or only how many were checked when the server hides a few matches (D4614)', () => {
    // Arrange
    const view = { sampleSize: 40, decided: 3, keptShare: 1, skippedConditions: [], hints: [] };

    // Act
    const counted = resultMessageOf({ ...view, matched: 12 });
    const hidden = resultMessageOf({ ...view, matched: null, decided: null, keptShare: null });

    // Assert
    expect(counted).toEqual({ id: 'spam.rule.hints-result', values: { matched: 12, sampleSize: 40 } });
    expect(hidden).toEqual({ id: 'spam.rule.hints-result-hidden', values: { sampleSize: 40 } });
  });
});
