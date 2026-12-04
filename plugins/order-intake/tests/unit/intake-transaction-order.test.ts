import { type IntakeHoldReason, toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { HoldAlreadyHandledError } from '../../domain/errors';
import { IntakeTransaction, type Placement } from '../../application/intake-transaction';
import { acceptedAnswerOf } from '../../domain/accepted-answer';
import type { AbandonedCapture, AbandonedConversion } from '../../domain/abandoned-checkout';
import { REPLAY_WINDOW_MS } from '../../domain/constants';
import type { IntakeClaim } from '../../domain/intake';
import { newIntakeHoldOf } from '../../domain/intake-hold-record';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';
import { A_CONTEXT, A_HOLD_ID, recordingTransactionPorts, type StepLog } from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const QUOTE_HASH = 'a'.repeat(64);
const RECEIVED_AT = new Date('2026-11-28T12:00:00Z');
const OTHER_DEVICE = '9c8e1d2a-3b4c-4d5e-8f6a-0b7f3c1e6a2d';

const aPlacement = (): Placement => ({
  scope: SCOPE,
  quoteHash: QUOTE_HASH,
  token: aVerifiedToken(),
  draft: aDraft(),
  channel: 'storefront',
  signals: [],
  pricedWith: { orderCount: 0, uses: new Map() },
  receivedAt: RECEIVED_AT,
});

/**
 * The hold a duplicate of the placement wrote first: by `deviceId`, `msBefore` ms before the placement arrived, held
 * for `reasons` (a failed Turnstile by default).
 */
const aHoldClaim = (
  deviceId: string,
  msBefore: number,
  reasons: readonly IntakeHoldReason[] = ['TURNSTILE_FAILED'],
): IntakeClaim => ({
  kind: 'hold',
  id: A_HOLD_ID,
  deviceId,
  reasons,
  createdAt: new Date(RECEIVED_AT.getTime() - msBefore),
  answer: acceptedAnswerOf({ id: A_HOLD_ID, track: null, token: aVerifiedToken(), draft: aDraft() }),
});

/** A hold of {@link aDraft} held as a test order. */
const aHold = () =>
  newIntakeHoldOf({
    scope: SCOPE,
    quoteHash: QUOTE_HASH,
    token: aVerifiedToken(),
    draft: aDraft(),
    reasons: [{ code: 'TEST_ORDER' }],
    device: null,
    signals: [],
    receivedAt: RECEIVED_AT,
  });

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
      'markConverted',
      'addOutbox',
    ];
    expect(steps.slice(-tail.length)).toEqual(tail);
    expect(steps.slice(steps.indexOf('recordOfferUses'))).not.toContain('buildOrder');
  });

  it('places a merchant order without a quote hash: no quote lock or claim, no abandoned conversion (D4110)', async () => {
    // Arrange
    const steps: StepLog = [];
    const transaction = new IntakeTransaction(recordingTransactionPorts(steps));
    const draft = { ...aDraft(), deviceId: null, pageMs: null, formMs: null };

    // Act
    const outcome = await transaction.place(A_CONTEXT, {
      ...aPlacement(),
      quoteHash: null,
      draft,
      channel: 'dashboard',
    });

    // Assert
    expect(outcome).toEqual({ kind: 'placed', codOrderId: '5100000000000000001', orderNumber: '#00000001' });
    expect(steps.slice(0, 2)).toEqual(['lockBuyer', 'buyerSnapshot']);
    expect(steps).not.toContain('lockQuote');
    expect(steps).not.toContain('findClaim');
    expect(steps).not.toContain('markConverted');
    expect(steps.slice(-3)).toEqual(['insertCodOrder', 'bumpCounter', 'addOutbox']);
  });

  it("converts the buyer's abandoned checkout by device and phone only, stamped with the submit's arrival (D3471)", async () => {
    // Arrange
    const conversions: AbandonedConversion[] = [];
    const ports = recordingTransactionPorts([]);
    const transaction = new IntakeTransaction({
      ...ports,
      abandoned: {
        ...ports.abandoned,
        markConverted: (_ctx, _scope, conversion) => {
          conversions.push(conversion);
          return Promise.resolve();
        },
      },
    });

    // Act
    await transaction.place(A_CONTEXT, aPlacement());

    // Assert
    expect(conversions).toEqual([
      { deviceId: aDraft().deviceId, phoneE164: '+213555123456', codOrderId: '5100000000000000001', at: RECEIVED_AT },
    ]);
  });

  it("marks the buyer's abandoned checkout on hold in the hold's own transaction, from the held form (#342)", async () => {
    // Arrange
    const steps: StepLog = [];
    const marks: { capture: AbandonedCapture; at: Date }[] = [];
    const ports = recordingTransactionPorts(steps);
    const transaction = new IntakeTransaction({
      ...ports,
      abandoned: {
        ...ports.abandoned,
        markOnHold: (_ctx, _scope, capture, at) => {
          steps.push('markOnHold');
          marks.push({ capture, at });
          return Promise.resolve();
        },
      },
    });
    const draft = aDraft();

    // Act
    const outcome = await transaction.hold(A_CONTEXT, SCOPE, aHold());

    // Assert
    expect(outcome).toEqual({ kind: 'held', holdId: A_HOLD_ID });
    expect(steps).toEqual(['lockQuote', 'findClaim', 'insertHold', 'markOnHold']);
    const { orderClient } = draft;
    expect(marks).toEqual([
      {
        capture: {
          deviceId: draft.deviceId,
          phoneE164: orderClient.phone,
          customerName: orderClient.name,
          wilayaCode: orderClient.provinceCode,
          communeOns: Number(orderClient.townOns),
          address: orderClient.address ?? null,
          stopdesk: draft.stopdesk,
          items: draft.orderItems.map(({ variantId, quantity }) => ({ variantId, quantity })),
          fbp: draft.fbp ?? null,
        },
        at: RECEIVED_AT,
      },
    ]);
  });

  it('marks nothing on hold when a concurrent claim of the token wins', async () => {
    // Arrange
    const steps: StepLog = [];
    const transaction = new IntakeTransaction(recordingTransactionPorts(steps, aHoldClaim(OTHER_DEVICE, 1_000)));

    // Act
    const outcome = await transaction.hold(A_CONTEXT, SCOPE, aHold());

    // Assert
    expect(outcome.kind).toBe('claimed');
    expect(steps).toEqual(['lockQuote', 'findClaim']);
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

  it('adopts the hold its own duplicate wrote inside the replay window and places the order', async () => {
    // Arrange
    const steps: StepLog = [];
    const claim = aHoldClaim(aDraft().deviceId, 2_000);
    const transaction = new IntakeTransaction(recordingTransactionPorts(steps, claim));

    // Act
    const outcome = await transaction.place(A_CONTEXT, aPlacement());

    // Assert
    expect(outcome).toEqual({ kind: 'placed', codOrderId: '5100000000000000001', orderNumber: '#00000001' });
    expect(steps.slice(0, 4)).toEqual(['lockQuote', 'findClaim', `deleteHold:${A_HOLD_ID}`, 'lockBuyer']);
    expect(steps).toContain('addOutbox');
  });

  it.each([
    ['a hold from another device', aHoldClaim(OTHER_DEVICE, 2_000)],
    ['a hold of the same device outside the replay window', aHoldClaim(aDraft().deviceId, REPLAY_WINDOW_MS + 1)],
    [
      'a spam hold of the same device (D4508)',
      aHoldClaim(aDraft().deviceId, 2_000, ['TURNSTILE_FAILED', 'TEST_ORDER']),
    ],
    ['a velocity hold of the same device', aHoldClaim(aDraft().deviceId, 2_000, ['DEVICE_VELOCITY'])],
    [
      'a placed order of the same device',
      {
        kind: 'order',
        id: '5100000000000000009',
        orderNumber: '#00000009',
        deviceId: aDraft().deviceId,
        createdAt: new Date(RECEIVED_AT.getTime() - 2_000),
      } satisfies IntakeClaim,
    ],
  ])('keeps the claim of %s and writes nothing', async (_name, claim) => {
    // Arrange
    const steps: StepLog = [];
    const transaction = new IntakeTransaction(recordingTransactionPorts(steps, claim));

    // Act
    const outcome = await transaction.place(A_CONTEXT, aPlacement());

    // Assert
    expect(outcome).toEqual({ kind: 'claimed', claim });
    expect(steps).toEqual(['lockQuote', 'findClaim']);
  });
});

describe('a hold release placement (D4507)', () => {
  /** Ports whose hold store answers `deleted` for every delete. */
  const portsDeleting = (steps: StepLog, deleted: boolean, claim: IntakeClaim | null = null) => {
    const ports = recordingTransactionPorts(steps, claim);
    const remove = ports.holds.delete.bind(ports.holds);
    return {
      ...ports,
      holds: {
        ...ports.holds,
        delete: async (...args: Parameters<typeof remove>) => (await remove(...args)) && deleted,
      },
    };
  };

  it('takes the quote lock, deletes its hold, then places as usual', async () => {
    // Arrange
    const steps: StepLog = [];
    const transaction = new IntakeTransaction(portsDeleting(steps, true));

    // Act
    const outcome = await transaction.place(A_CONTEXT, { ...aPlacement(), releasesHoldId: A_HOLD_ID });

    // Assert
    expect(outcome).toMatchObject({ kind: 'placed' });
    expect(steps.slice(0, 2)).toEqual(['lockQuote', `deleteHold:${A_HOLD_ID}`]);
  });

  it('throws and places nothing when a concurrent release or discard deleted the hold first', async () => {
    // Arrange
    const steps: StepLog = [];
    const transaction = new IntakeTransaction(portsDeleting(steps, false));

    // Act
    const placing = transaction.place(A_CONTEXT, { ...aPlacement(), releasesHoldId: A_HOLD_ID });

    // Assert
    await expect(placing).rejects.toBeInstanceOf(HoldAlreadyHandledError);
    expect(steps).toEqual(['lockQuote', `deleteHold:${A_HOLD_ID}`]);
  });

  it('a clean twin keeps a hold a concurrent release deleted first, so the token places no second order', async () => {
    // Arrange
    const steps: StepLog = [];
    const claim = aHoldClaim(aDraft().deviceId, 2_000);
    const transaction = new IntakeTransaction(portsDeleting(steps, false, claim));

    // Act
    const outcome = await transaction.place(A_CONTEXT, aPlacement());

    // Assert
    expect(outcome).toEqual({ kind: 'claimed', claim });
    expect(steps).toEqual(['lockQuote', 'findClaim', `deleteHold:${A_HOLD_ID}`]);
  });
});
