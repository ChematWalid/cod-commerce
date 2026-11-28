import { describe, expect, it } from 'vitest';
import { addCode, codeFeedback } from '../../src/checkout/code-feedback';
import { publicQuoteFixture } from '../support/storefront-fixtures';

const DISCOUNT = { offerId: '7300000000000000001', kind: 'code', amount: 500 };

describe('discount code feedback', () => {
  it('reports a rejected code with the reason the quote gives', () => {
    // Arrange
    const quote = publicQuoteFixture({ rejectedCodes: [{ code: 'NOPE', reason: 'not_found' }] });
    // Act
    const feedback = codeFeedback(['NOPE'], quote);
    // Assert
    expect(feedback).toEqual([{ code: 'NOPE', state: 'rejected', reason: 'not_found' }]);
  });

  it('reports a code as accepted when an applied discount carries it', () => {
    // Arrange
    const quote = publicQuoteFixture({ applied: [{ ...DISCOUNT, code: 'INFLU10' }] });
    // Act
    const feedback = codeFeedback(['INFLU10'], quote);
    // Assert
    expect(feedback).toEqual([{ code: 'INFLU10', state: 'accepted' }]);
  });

  it('matches the code the quote echoes trimmed and upper-cased to the code as typed', () => {
    // Arrange
    const quote = publicQuoteFixture({
      applied: [{ ...DISCOUNT, code: 'INFLU10' }],
      rejectedCodes: [{ code: 'OLD5', reason: 'ended' }],
    });
    // Act
    const feedback = codeFeedback([' influ10 ', 'old5'], quote);
    // Assert
    expect(feedback).toEqual([
      { code: ' influ10 ', state: 'accepted' },
      { code: 'old5', state: 'rejected', reason: 'ended' },
    ]);
  });

  it('says nothing about a code the quote does not answer for yet', () => {
    // Act
    const feedback = codeFeedback(['LATER'], publicQuoteFixture());
    // Assert
    expect(feedback).toEqual([]);
  });

  it('adds a trimmed code once, up to the quote limit, and ignores an empty one', () => {
    // Act
    const once = addCode(['INFLU10'], ' influ10 ');
    const empty = addCode([], '   ');
    const added = addCode(['A1'], ' b2 ');
    const full = addCode(['A1', 'A2', 'A3', 'A4', 'A5'], 'A6');
    // Assert
    expect(once).toEqual(['INFLU10']);
    expect(empty).toEqual([]);
    expect(added).toEqual(['A1', 'b2']);
    expect(full).toEqual(['A1', 'A2', 'A3', 'A4', 'A5']);
  });
});
