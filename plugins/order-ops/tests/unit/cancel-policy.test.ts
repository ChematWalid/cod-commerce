import { describe, expect, it } from 'vitest';
import { BLOCK_CANCEL, type CancelRequestFacts, cancelReasonOf, STAFF_CANCEL } from '../../domain/cancel-policy';
import { NO_REASON_GIVEN, ORDER_OPS_ERROR_CODES } from '../../domain/constants';

const REASON_ID = '7301';
const plainReason = { archived: false, askForNote: false };

const facts = (overrides: Partial<CancelRequestFacts>): CancelRequestFacts => ({
  requireReason: false,
  reasonsConfigured: true,
  reasonId: undefined,
  reason: null,
  note: undefined,
  ...overrides,
});

describe('cancelReasonOf', () => {
  it('cancels instantly with no reason given when the business has no reasons, even if it requires one', () => {
    // Act
    const outcome = cancelReasonOf(facts({ requireReason: true, reasonsConfigured: false }));

    // Assert
    expect(outcome).toBe(NO_REASON_GIVEN);
  });

  it('cancels with no reason given when reasons exist but are optional', () => {
    // Act
    const outcome = cancelReasonOf(facts({ requireReason: false }));

    // Assert
    expect(outcome).toBe(NO_REASON_GIVEN);
  });

  it('refuses a cancel without a reason when the business requires one', () => {
    // Act
    const cancel = (): unknown => cancelReasonOf(facts({ requireReason: true }));

    // Assert
    expect(cancel).toThrow(expect.objectContaining({ code: ORDER_OPS_ERROR_CODES.CANCEL_REASON_REQUIRED }));
  });

  it('records the chosen reason', () => {
    // Act
    const outcome = cancelReasonOf(facts({ requireReason: true, reasonId: REASON_ID, reason: plainReason }));

    // Assert
    expect(outcome).toEqual({ reasonId: REASON_ID });
  });

  it('refuses a reason id the business does not have', () => {
    // Act
    const cancel = (): unknown => cancelReasonOf(facts({ reasonId: REASON_ID, reason: null }));

    // Assert
    expect(cancel).toThrow(expect.objectContaining({ code: ORDER_OPS_ERROR_CODES.CANCEL_REASON_UNKNOWN }));
  });

  it('refuses an archived reason', () => {
    // Act
    const cancel = (): unknown =>
      cancelReasonOf(facts({ reasonId: REASON_ID, reason: { ...plainReason, archived: true } }));

    // Assert
    expect(cancel).toThrow(expect.objectContaining({ code: ORDER_OPS_ERROR_CODES.CANCEL_REASON_ARCHIVED }));
  });

  it.each([undefined, '', '   '])('refuses a reason that asks for a note when the note is %j', (note) => {
    // Act
    const cancel = (): unknown =>
      cancelReasonOf(facts({ reasonId: REASON_ID, reason: { ...plainReason, askForNote: true }, note }));

    // Assert
    expect(cancel).toThrow(expect.objectContaining({ code: ORDER_OPS_ERROR_CODES.CANCEL_NOTE_REQUIRED }));
  });

  it('accepts a reason that asks for a note when the note is written', () => {
    // Act
    const outcome = cancelReasonOf(
      facts({ reasonId: REASON_ID, reason: { ...plainReason, askForNote: true }, note: 'Wants it next month' }),
    );

    // Assert
    expect(outcome).toEqual({ reasonId: REASON_ID });
  });

  it("lets a customer block's cancel through without a reason even when one is required (D4705)", () => {
    // Act
    const outcome = cancelReasonOf(facts({ requireReason: true }), BLOCK_CANCEL);
    const staff = (): unknown => cancelReasonOf(facts({ requireReason: true }), STAFF_CANCEL);

    // Assert
    expect(outcome).toBe(NO_REASON_GIVEN);
    expect(staff).toThrow(expect.objectContaining({ code: ORDER_OPS_ERROR_CODES.CANCEL_REASON_REQUIRED }));
  });

  it("still refuses a block's cancel naming a reason of another business", () => {
    // Act
    const cancel = (): unknown => cancelReasonOf(facts({ reasonId: REASON_ID, reason: null }), BLOCK_CANCEL);

    // Assert
    expect(cancel).toThrow(expect.objectContaining({ code: ORDER_OPS_ERROR_CODES.CANCEL_REASON_UNKNOWN }));
  });
});
