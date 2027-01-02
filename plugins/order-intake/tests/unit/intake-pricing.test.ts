import { describe, expect, it } from 'vitest';
import { decideIntakePricing, holdableToken, quoteDrifted } from '../../domain/intake-pricing';
import { aQuote } from '../support/intake-fixtures';

describe('decideIntakePricing (D3404, #322)', () => {
  it('refuses a history-free token whose buyer history changes the total', () => {
    // Arrange
    const token = { delivery: 'resolved' as const, historyPriced: false, total: 4_000, applied: [] };

    // Act
    const decision = decideIntakePricing(token, aQuote({ total: 4_500 }), aQuote({ total: 4_000 }));

    // Assert
    expect(decision).toBe('mismatch');
  });

  it('honours a history-free token when history changes nothing', () => {
    // Arrange
    const token = { delivery: 'resolved' as const, historyPriced: false, total: 4_000, applied: [] };
    const history = aQuote({ total: 4_000 });

    // Act
    const decision = decideIntakePricing(token, history, aQuote({ total: 4_000 }));

    // Assert
    expect(decision).toBe('honour');
    expect(quoteDrifted(token, history)).toBe(false);
  });

  it('honours a history-priced token at token prices when a price changed', () => {
    // Arrange
    const token = { delivery: 'resolved' as const, historyPriced: true, total: 4_000, applied: [] };
    const history = aQuote({ total: 4_200 });

    // Act
    const decision = decideIntakePricing(token, history, aQuote({ total: 3_900 }));

    // Assert
    expect(decision).toBe('honour');
    expect(quoteDrifted(token, history)).toBe(true);
  });

  it('refuses an intake whose fresh quote has unresolved delivery', () => {
    // Arrange
    const token = { delivery: 'resolved' as const, historyPriced: true, total: 4_000, applied: [] };
    const unresolved = aQuote({ delivery: { ...aQuote().delivery, resolved: false } });

    // Act
    const decision = decideIntakePricing(token, unresolved, unresolved);

    // Assert
    expect(decision).toBe('mismatch');
  });

  it('refuses an intake whose fresh quote has an unavailable line', () => {
    // Arrange
    const token = { delivery: 'resolved' as const, historyPriced: true, total: 4_000, applied: [] };
    const unavailable = aQuote({
      available: false,
      lineProblems: [{ variantId: '7', reason: 'sold-out' }],
      quoteToken: null,
      expiresAt: null,
    });

    // Act
    const decision = decideIntakePricing(token, unavailable, unavailable);

    // Assert
    expect(decision).toBe('mismatch');
  });

  it('refuses a history-priced token whose offer the buyer has used up since it was signed', () => {
    // Arrange
    const token = {
      delivery: 'resolved' as const,
      historyPriced: true,
      total: 3_300,
      applied: [{ offerId: '9', amount: 700 }],
    };
    const history = aQuote({ total: 4_000, skipped: [{ offerId: '9', reason: 'per_buyer_limit' }] });

    // Act
    const decision = decideIntakePricing(token, history, history);

    // Assert
    expect(decision).toBe('mismatch');
  });

  it('refuses a history-priced token whose offer the buyer is no longer in the audience of', () => {
    // Arrange
    const token = {
      delivery: 'resolved' as const,
      historyPriced: true,
      total: 3_300,
      applied: [{ offerId: '9', amount: 700 }],
    };
    const history = aQuote({ total: 4_000, skipped: [{ offerId: '9', reason: 'audience' }] });

    // Act
    const decision = decideIntakePricing(token, history, aQuote({ total: 3_300 }));

    // Assert
    expect(decision).toBe('mismatch');
  });

  it('refuses a history-priced token whose code the buyer has used up since it was signed', () => {
    // Arrange
    const token = {
      delivery: 'resolved' as const,
      historyPriced: true,
      total: 3_300,
      applied: [{ offerId: '9', amount: 700, code: 'WELCOME' }],
    };
    const history = aQuote({ total: 4_000, rejectedCodes: [{ code: 'WELCOME', reason: 'per_buyer_limit' }] });

    // Act
    const decision = decideIntakePricing(token, history, history);

    // Assert
    expect(decision).toBe('mismatch');
  });

  it('honours a history-priced token whose offer the merchant ended: a price drift', () => {
    // Arrange
    const token = {
      delivery: 'resolved' as const,
      historyPriced: true,
      total: 3_300,
      applied: [{ offerId: '9', amount: 700 }],
    };
    const history = aQuote({ total: 4_000, skipped: [{ offerId: '9', reason: 'ended' }] });

    // Act
    const decision = decideIntakePricing(token, history, history);

    // Assert
    expect(decision).toBe('honour');
  });

  it('honours a history-priced token whose offers all still apply', () => {
    // Arrange
    const token = {
      delivery: 'resolved' as const,
      historyPriced: true,
      total: 3_300,
      applied: [{ offerId: '9', amount: 700 }],
    };
    const applied = [{ offerId: '9', kind: 'product_discount', amount: 700 }];
    const history = aQuote({ total: 3_300, applied, skipped: [{ offerId: '4', reason: 'per_buyer_limit' }] });

    // Act
    const decision = decideIntakePricing(token, history, history);

    // Assert
    expect(decision).toBe('honour');
  });

  it('refuses a history-free token whose offer the buyer has used up, whatever the totals', () => {
    // Arrange
    const token = {
      delivery: 'resolved' as const,
      historyPriced: false,
      total: 3_300,
      applied: [{ offerId: '9', amount: 700 }],
    };
    const history = aQuote({ total: 3_300, skipped: [{ offerId: '9', reason: 'per_buyer_limit' }] });

    // Act
    const decision = decideIntakePricing(token, history, history);

    // Assert
    expect(decision).toBe('mismatch');
  });
});

describe('decideIntakePricing and the delivery claim (#358)', () => {
  it('refuses a token signed with an unresolved delivery even when the destination resolves now', () => {
    // Arrange
    const token = { delivery: 'unresolved' as const, historyPriced: true, total: 3_500, applied: [] };
    const history = aQuote({ total: 4_000 });

    // Act
    const decision = decideIntakePricing(token, history, history);

    // Assert
    expect(decision).toBe('mismatch');
  });

  it('still honours a token signed before the claim existed', () => {
    // Arrange
    const token = { delivery: 'unsigned' as const, historyPriced: true, total: 4_000, applied: [] };
    const history = aQuote({ total: 4_000 });

    // Act
    const decision = decideIntakePricing(token, history, history);

    // Assert
    expect(decision).toBe('honour');
  });
});

describe('holdableToken (#358)', () => {
  it('holds a token whose delivery resolved when it was signed', () => {
    // Arrange
    const token = { delivery: 'resolved' } as const;

    // Act
    const holdable = holdableToken(token);

    // Assert
    expect(holdable).toBe(true);
  });

  it('never holds a token whose delivery was unresolved: its shipping 0 is no price', () => {
    // Arrange
    const token = { delivery: 'unresolved' } as const;

    // Act
    const holdable = holdableToken(token);

    // Assert
    expect(holdable).toBe(false);
  });

  it('never holds a token signed before the claim existed', () => {
    // Arrange
    const token = { delivery: 'unsigned' } as const;

    // Act
    const holdable = holdableToken(token);

    // Assert
    expect(holdable).toBe(false);
  });
});
