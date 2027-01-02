import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cancelRequestOf, NO_CHOICE } from '../../dashboard/model/block-cancel';
import {
  BLOCK_REASONS,
  blockModelOf,
  blockResultOf,
  blockWordingOf,
  UNBLOCK_MESSAGE_IDS,
} from '../../dashboard/model/block-dialog';

const catalogue = (language: 'en' | 'ar'): string =>
  readFileSync(join(__dirname, `../../dashboard/i18n/${language}.po`), 'utf8');

const messageOf = (language: 'en' | 'ar', id: string): string => {
  const match = new RegExp(`msgid "${id}"\\nmsgstr "(.*)"`, 'u').exec(catalogue(language));
  return match?.[1] ?? '';
};

describe('block dialog wording', () => {
  it('takes the placed-orders count from the API and offers the cancel box only when some can be cancelled', () => {
    // Arrange
    const withCancel = { ...blockModelOf(null), ordersPlaced: 5, cancellable: 2 };
    const without = { ...blockModelOf(null), ordersPlaced: 5 };

    // Act
    const offered = blockWordingOf(withCancel, 'Sara', false);
    const hidden = blockWordingOf(without, 'Sara', false);

    // Assert
    expect(offered.bodyValues).toEqual({ name: 'Sara', count: 5 });
    expect(offered.cancelBox).toEqual({ id: 'customers.block-cancel-box', values: { count: 2 } });
    expect(hidden.cancelBox).toBeNull();
  });

  it('keeps the refusal sentence and the orders-stay sentence in the English catalogue', () => {
    // Arrange / Act
    const body = messageOf('en', 'customers.block-body');
    const box = messageOf('en', 'customers.block-cancel-box');

    // Assert
    expect(body).toContain('New orders from this number will be refused on all your stores.');
    expect(body).toContain('one { The # order already placed stays as it is.}');
    expect(body).toContain('other { The # orders already placed stay as they are.}');
    expect(box).toContain("Also cancel the order that hasn't shipped yet");
  });

  it('never says "0 orders already placed": English drops the sentence, Arabic has its zero form', () => {
    // Arrange / Act
    const english = messageOf('en', 'customers.block-body');
    const arabic = messageOf('ar', 'customers.block-body');

    // Assert
    expect(english).toContain('{count, plural, =0 {}');
    expect(english).not.toContain('# orders already placed stay}} as');
    expect(arabic).toContain('{count, plural, zero {');
  });

  it('says the unshipped orders are cancelled, not kept, while the box is ticked (issue 709)', () => {
    // Arrange
    const model = { ...blockModelOf(null), ordersPlaced: 5, cancellable: 2 };

    // Act
    const ticked = blockWordingOf(model, 'Sara', true);

    // Assert
    expect(ticked.bodyId).toBe('customers.block-body-cancel');
    expect(ticked.bodyValues).toEqual({ name: 'Sara', count: 2, rest: 3 });
    expect(blockWordingOf(model, 'Sara', false).bodyId).toBe('customers.block-body');
    expect(messageOf('en', ticked.bodyId)).toContain('will be cancelled');
    expect(messageOf('ar', ticked.bodyId)).toContain('سيُلغى');
    for (const language of ['en', 'ar'] as const) {
      expect(messageOf(language, ticked.bodyId)).toContain('{rest, plural,');
    }
  });

  it('asks before an unblock, in both catalogues, naming the customer', () => {
    // Arrange / Act / Assert
    for (const id of Object.values(UNBLOCK_MESSAGE_IDS)) {
      expect(messageOf('en', id)).not.toBe('');
      expect(messageOf('ar', id)).not.toBe('');
    }
    expect(messageOf('en', UNBLOCK_MESSAGE_IDS.body)).toContain('{name}');
    expect(messageOf('ar', UNBLOCK_MESSAGE_IDS.body)).toContain('{name}');
  });

  it('writes every reason of the ban list in both catalogues', () => {
    // Arrange / Act / Assert
    for (const reason of BLOCK_REASONS) {
      const id = `customers.reason-${reason.replace('_', '-')}`;
      expect(messageOf('en', id)).not.toBe('');
      expect(messageOf('ar', id)).not.toBe('');
    }
  });
});

describe('block result summary', () => {
  it('says blocked, then only the counts that are not zero', () => {
    // Arrange
    const result = { created: true, cancelled: 2, skipped: 0, failed: 1, inDoubt: 0, remaining: 0, madeForParcels: [] };

    // Act
    const lines = blockResultOf(result);

    // Assert
    expect(lines.map((line) => line.id)).toEqual([
      'customers.result-blocked',
      'customers.result-cancelled',
      'customers.result-failed',
    ]);
  });

  it('says apart which failed orders wait for an answer about their parcel, in both catalogues', () => {
    const lines = blockResultOf({
      created: true,
      cancelled: 0,
      skipped: 0,
      failed: 3,
      inDoubt: 2,
      remaining: 0,
      madeForParcels: [],
    });

    expect(lines.slice(1)).toEqual([
      { id: 'customers.result-failed', values: { count: 1 } },
      { id: 'customers.result-in-doubt', values: { count: 2 } },
    ]);
    expect(messageOf('en', 'customers.result-in-doubt')).not.toBe('');
    expect(messageOf('ar', 'customers.result-in-doubt')).not.toBe('');
  });

  it('names the orders left because they were made for found parcels, in both catalogues', () => {
    const counts = { created: true, cancelled: 0, skipped: 0, failed: 0, inDoubt: 0, remaining: 0 };

    const line = blockResultOf({ ...counts, madeForParcels: ['#00000009'] }).at(-1);

    expect(line).toMatchObject({ id: 'customers.result-made-for-parcels', values: { count: 1 } });
    expect(line?.values.numbers).toContain('#00000009');
    expect(messageOf('en', 'customers.result-made-for-parcels')).not.toBe('');
    expect(messageOf('ar', 'customers.result-made-for-parcels')).not.toBe('');
  });

  it('says how many unshipped orders the cap left, and offers to cancel the rest, in both catalogues', () => {
    // Arrange
    const result = {
      created: true,
      cancelled: 200,
      skipped: 0,
      failed: 0,
      inDoubt: 0,
      remaining: 40,
      madeForParcels: [],
    };

    // Act
    const lines = blockResultOf(result);

    // Assert
    expect(lines.at(-1)).toEqual({ id: 'customers.result-remaining', values: { count: 40 } });
    for (const id of ['customers.result-remaining', 'customers.cancel-rest']) {
      expect(messageOf('en', id)).not.toBe('');
      expect(messageOf('ar', id)).not.toBe('');
    }
  });

  it('says so when the number was already blocked', () => {
    // Arrange / Act
    const lines = blockResultOf({
      created: false,
      cancelled: 0,
      skipped: 0,
      failed: 0,
      inDoubt: 0,
      remaining: 0,
      madeForParcels: [],
    });

    // Assert
    expect(lines).toEqual([{ id: 'customers.result-already-blocked', values: { count: 0 } }]);
  });
});

describe("the block's cancel reason (issue 619)", () => {
  const cancelReasons = [
    { id: '1', name: 'Fake', askForNote: false },
    { id: '2', name: 'Other', askForNote: true },
  ];

  it('holds the block back while a required reason or its note is missing', () => {
    // Arrange
    const model = { reasonRequired: true, cancelReasons };

    // Act
    const none = cancelRequestOf(model, NO_CHOICE);
    const noNote = cancelRequestOf(model, { reasonId: '2', note: '  ' });

    // Assert
    expect([none, noNote]).toEqual([null, null]);
  });

  it('sends the chosen reason, its trimmed note, or nothing when none is required', () => {
    // Arrange
    const model = { reasonRequired: false, cancelReasons };

    // Act / Assert
    expect(cancelRequestOf(model, NO_CHOICE)).toEqual({});
    expect(cancelRequestOf(model, { reasonId: '1', note: 'ignored' })).toEqual({ cancelReasonId: '1' });
    expect(cancelRequestOf(model, { reasonId: '2', note: ' late ' })).toEqual({ cancelReasonId: '2', note: 'late' });
  });
});
