import type { PublicQuote } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type LiveQuoteSnapshot, quoteRefusesOrder, quoteVerdict } from '../../src/checkout/live-quote';
import { publicQuoteFixture, quoteWithDelivery } from '../support/storefront-fixtures';

describe('quote verdict', () => {
  const ready = (quote: PublicQuote): LiveQuoteSnapshot => ({
    status: 'ready',
    quote,
    body: { lines: [{ variantId: '6001', quantity: 1 }], destination: { provinceCode: '16', stopdesk: false } },
    receivedAt: 0,
    serverDate: null,
  });

  it('refuses submit when the delivery is unresolved', () => {
    // Act
    const verdict = quoteVerdict(ready(quoteWithDelivery({ resolved: false, fee: 0, price: 0 })));
    // Assert
    expect(verdict).toEqual({ canSubmit: false, notice: 'notDelivered' });
  });

  it.each([
    [['pack-changed'], 'chooseAgain'],
    [['choice-needed', 'pack-changed'], 'chooseAgain'],
    [['pack-changed', 'sold-out'], 'unavailable'],
    [['too-many-units'], 'unavailable'],
  ] as const)('a quote refused for %j reads as %s', (reasons, notice) => {
    const lineProblems = reasons.map((reason) => ({ variantId: '6001', reason }));

    expect(quoteVerdict(ready(publicQuoteFixture({ available: false, quoteToken: null, lineProblems })))).toEqual({
      canSubmit: false,
      notice,
    });
  });

  it('refuses submit when a product is unavailable', () => {
    // Act
    const verdict = quoteVerdict(ready(publicQuoteFixture({ available: false, quoteToken: null })));
    // Assert
    expect(verdict).toEqual({ canSubmit: false, notice: 'unavailable' });
  });

  it('allows submit for a resolved, available, signed quote', () => {
    // Act
    const verdict = quoteVerdict(ready(publicQuoteFixture()));
    // Assert
    expect(verdict).toEqual({ canSubmit: true, notice: null });
  });

  it('shows no delivery notice before a wilaya is chosen', () => {
    // Arrange
    const snapshot = { ...ready(quoteWithDelivery({ resolved: false })), body: { lines: [] } };
    // Act
    const verdict = quoteVerdict(snapshot);
    // Assert
    expect(verdict).toEqual({ canSubmit: false, notice: null });
  });
});

describe('quote refusing the order', () => {
  it('refuses the order when the verdict blocks it with a notice', () => {
    // Act
    const refused = (['notDelivered', 'unavailable', 'quoteFailed'] as const).map((notice) =>
      quoteRefusesOrder({ canSubmit: false, notice }),
    );
    // Assert
    expect(refused).toEqual([true, true, true]);
  });

  it('does not refuse the order while the verdict only waits (pending quote, no wilaya yet) or allows it', () => {
    // Act
    const waiting = quoteRefusesOrder({ canSubmit: false, notice: null });
    const allowed = quoteRefusesOrder({ canSubmit: true, notice: null });
    // Assert
    expect(waiting).toBe(false);
    expect(allowed).toBe(false);
  });
});
