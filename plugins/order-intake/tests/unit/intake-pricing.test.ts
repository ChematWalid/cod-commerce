import { describe, expect, it } from 'vitest';
import { decideIntakePricing, quoteDrifted } from '../../domain/intake-pricing';
import { aQuote } from '../support/intake-fixtures';

describe('decideIntakePricing (D3404, #322)', () => {
  it('refuses a history-free token whose buyer history changes the total', () => {
    // Arrange
    const token = { historyPriced: false, total: 4_000 };

    // Act
    const decision = decideIntakePricing(token, aQuote({ total: 4_500 }), aQuote({ total: 4_000 }));

    // Assert
    expect(decision).toBe('mismatch');
  });

  it('honours a history-free token when history changes nothing', () => {
    // Arrange
    const token = { historyPriced: false, total: 4_000 };
    const history = aQuote({ total: 4_000 });

    // Act
    const decision = decideIntakePricing(token, history, aQuote({ total: 4_000 }));

    // Assert
    expect(decision).toBe('honour');
    expect(quoteDrifted(token, history)).toBe(false);
  });

  it('honours a history-priced token at token prices when a price changed', () => {
    // Arrange
    const token = { historyPriced: true, total: 4_000 };
    const history = aQuote({ total: 4_200 });

    // Act
    const decision = decideIntakePricing(token, history, aQuote({ total: 3_900 }));

    // Assert
    expect(decision).toBe('honour');
    expect(quoteDrifted(token, history)).toBe(true);
  });

  it('refuses an intake whose fresh quote has unresolved delivery', () => {
    // Arrange
    const token = { historyPriced: true, total: 4_000 };
    const unresolved = aQuote({ delivery: { ...aQuote().delivery, resolved: false } });

    // Act
    const decision = decideIntakePricing(token, unresolved, unresolved);

    // Assert
    expect(decision).toBe('mismatch');
  });

  it('refuses an intake whose fresh quote has an unavailable line', () => {
    // Arrange
    const token = { historyPriced: true, total: 4_000 };
    const unavailable = aQuote({ available: false, unavailableVariantIds: ['7'], quoteToken: null, expiresAt: null });

    // Act
    const decision = decideIntakePricing(token, unavailable, unavailable);

    // Assert
    expect(decision).toBe('mismatch');
  });
});
