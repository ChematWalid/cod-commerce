import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { IntakeTransaction } from '../../application/intake-transaction';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';
import { A_CONTEXT, recordingTransactionPorts, type StepLog } from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const QUOTE_HASH = 'a'.repeat(64);

describe('the intake transaction (D3405)', () => {
  it('takes the quote and buyer locks first and stock and the number last', async () => {
    // Arrange
    const steps: StepLog = [];
    const transaction = new IntakeTransaction(recordingTransactionPorts(steps));

    // Act
    const outcome = await transaction.place(A_CONTEXT, {
      scope: SCOPE,
      quoteHash: QUOTE_HASH,
      token: aVerifiedToken(),
      draft: aDraft(),
      channel: 'storefront',
      signals: [],
      pricedWith: { orderCount: 0, uses: new Map() },
      receivedAt: new Date('2026-11-28T12:00:00Z'),
    });

    // Assert
    expect(outcome).toEqual({ kind: 'placed', codOrderId: '5100000000000000001', orderNumber: '#00000001' });
    expect(steps.slice(0, 4)).toEqual(['lockQuote', 'findClaim', 'lockBuyer', 'buyerSnapshot']);
    const tail = [
      'recordOfferUses',
      'addCodPayment',
      'transitionPending',
      'nextOrderNumber',
      'setOrderNumber',
      'insertCodOrder',
      'bumpCounter',
      'addOutbox',
    ];
    expect(steps.slice(-tail.length)).toEqual(tail);
    expect(steps.slice(steps.indexOf('recordOfferUses'))).not.toContain('buildOrder');
  });

  it('rolls back to a lost race when the buyer ordered since pricing', async () => {
    // Arrange
    const steps: StepLog = [];
    const transaction = new IntakeTransaction(recordingTransactionPorts(steps));

    // Act
    const outcome = await transaction.place(A_CONTEXT, {
      scope: SCOPE,
      quoteHash: QUOTE_HASH,
      token: aVerifiedToken(),
      draft: aDraft(),
      channel: 'storefront',
      signals: [],
      pricedWith: { orderCount: 1, uses: new Map() },
      receivedAt: new Date('2026-11-28T12:00:00Z'),
    });

    // Assert
    expect(outcome).toEqual({ kind: 'race_lost' });
    expect(steps).not.toContain('ensureGuest');
  });
});
