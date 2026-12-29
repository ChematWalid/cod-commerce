import { type HeldOrderView, SPAM_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { SpamApiError } from '../../dashboard/model/errors';
import { runBulk } from '../../dashboard/model/held-bulk';
import { heldCountMessageOf } from '../../dashboard/model/held-count';
import { ALL_STORES, INITIAL_HELD_STATE } from '../../dashboard/model/held-list-state';
import {
  BULK_MAX,
  deviceKeysOf,
  NO_SELECTION,
  selectedOf,
  selectionStateOf,
  withAll,
  withToggled,
} from '../../dashboard/model/held-selection';
import { itemCountOf, reasonChipsOf } from '../../dashboard/model/held-view';
import { wilayaNameOf, wilayaOptionsOf, wilayasMatching } from '../../dashboard/model/wilaya-names';

const DEVICE = {
  key: 'dev-1',
  os: 'Windows',
  browser: 'Chrome',
  inApp: 'browser',
  deviceType: 'desktop',
  submissions24h: 1,
  phones24h: 1,
  wilayas24h: 1,
};

const orderOf = (id: string, device: HeldOrderView['device'] = null): HeldOrderView => ({
  id,
  storeId: '1' as HeldOrderView['storeId'],
  createdAt: '2026-12-05T10:00:00.000Z',
  expiresAt: '2026-12-19T10:00:00.000Z',
  customer: { name: 'Ali', phone: '0555 •• •• 55', provinceCode: '16', townOns: '1601' },
  items: [
    { variantId: '1', label: 'Tee', quantity: 2, contents: null },
    { variantId: '2', label: null, quantity: 3, contents: null },
  ],
  total: 4500,
  reasons: [],
  device,
});

describe('held table row selection', () => {
  const orders = [orderOf('3'), orderOf('2', DEVICE), orderOf('1', DEVICE)];

  it('reads none, some and all of the shown rows as ticked', () => {
    // Act / Assert
    expect(selectionStateOf(orders, NO_SELECTION)).toBe('none');
    expect(selectionStateOf(orders, withToggled(NO_SELECTION, '2', true))).toBe('some');
    expect(selectionStateOf(orders, withAll(orders, true))).toBe('all');
    expect(selectionStateOf(orders, withToggled(withAll(orders, true), '3', false))).toBe('some');
  });

  it('counts for nothing a tick on a row that is no longer shown', () => {
    // Arrange
    const ticked = new Set(['2', '99']);

    // Act
    const selected = selectedOf(orders, ticked);

    // Assert
    expect(selected.map(({ id }) => id)).toEqual(['2']);
    expect(selectionStateOf([], ticked)).toBe('none');
  });

  it('never ticks more than one bulk page', () => {
    // Arrange
    const many = Array.from({ length: BULK_MAX + 20 }, (_, index) => orderOf(String(index)));

    // Act
    const ticked = withAll(many, true);

    // Assert
    expect(ticked.size).toBe(BULK_MAX);
    expect(withAll(many, false).size).toBe(0);
  });

  it('lists each device of the selected rows once, and none for rows without a known device', () => {
    // Act / Assert
    expect(deviceKeysOf(orders)).toEqual(['dev-1']);
    expect(deviceKeysOf([orderOf('1')])).toEqual([]);
  });
});

describe('held table facts', () => {
  it('adds up the pieces of an order', () => {
    // Act / Assert
    expect(itemCountOf(orderOf('1'))).toBe(5);
  });

  it('names a rule behind a RULE chip, says so for a deleted one, and keeps other chips as they are', () => {
    // Act
    const chips = reasonChipsOf([
      { code: 'RULE', params: { ruleId: '7', ruleName: 'Big quantity' } },
      { code: 'RULE', params: { ruleId: '8' } },
      { code: 'RULE' },
      { code: 'JUNK_PHONE', params: { distinctDigits: 1 } },
    ]);

    // Assert
    expect(chips.map(({ messageId }) => messageId)).toEqual([
      'spam.reason-rule-named',
      'spam.reason-rule-deleted',
      'spam.reason-rule',
      'spam.reason-junk-phone',
    ]);
    expect(chips[0]?.values['name']).toContain('Big quantity');
    expect(chips[3]?.values).toEqual({ distinctDigits: 1 });
  });

  it('names a wilaya in the shown language and finds it by either name or code', () => {
    // Arrange
    const options = wilayaOptionsOf('en');

    // Act / Assert
    expect(wilayaNameOf('16', 'en')).toBe('Alger');
    expect(wilayaNameOf('16', 'ar-DZ')).toBe('الجزائر');
    expect(wilayaNameOf('99', 'en')).toBe('99');
    expect(wilayasMatching(options, 'alg').map(({ code }) => code)).toContain('16');
    expect(wilayasMatching(options, 'الجزائر').map(({ code }) => code)).toContain('16');
    expect(wilayasMatching(options, '16').map(({ code }) => code)).toContain('16');
    expect(wilayasMatching(options, 'zzzz')).toEqual([]);
    expect(wilayasMatching(options, '  ')).toHaveLength(options.length);
  });
});

describe('held count line', () => {
  const summary = {
    stores: [
      { storeId: 's1' as never, heldCount: 4 },
      { storeId: 's2' as never, heldCount: 3 },
    ],
    canBlock: true,
  };

  it('is exact from the summary without a search, per store or across all', () => {
    // Act
    const all = heldCountMessageOf(INITIAL_HELD_STATE, summary, 20, true);
    const one = heldCountMessageOf({ ...INITIAL_HELD_STATE, storeId: 's2' }, summary, 3, false);

    // Assert
    expect(all).toEqual({ id: 'spam.count-held', values: { count: 7 } });
    expect(one).toEqual({ id: 'spam.count-held', values: { count: 3 } });
  });

  it('counts only the rows shown under a search or device, and says when more wait', () => {
    // Act
    const searched = heldCountMessageOf(
      { ...INITIAL_HELD_STATE, storeId: ALL_STORES, search: 'ali' },
      summary,
      2,
      false,
    );
    const narrowed = heldCountMessageOf({ ...INITIAL_HELD_STATE, deviceKey: 'dev-1' }, summary, 50, true);
    const waiting = heldCountMessageOf(INITIAL_HELD_STATE, undefined, 5, false);

    // Assert
    expect(searched).toEqual({ id: 'spam.count-shown', values: { count: 2 } });
    expect(narrowed).toEqual({ id: 'spam.count-shown-more', values: { count: 50 } });
    expect(waiting.id).toBe('spam.count-shown');
  });
});

describe('held bulk run', () => {
  const gone = new SpamApiError(409, SPAM_ERROR_CODES.HOLD_ALREADY_HANDLED, undefined);
  const missing = new SpamApiError(404, SPAM_ERROR_CODES.HOLD_NOT_FOUND, undefined);
  const refused = new SpamApiError(409, SPAM_ERROR_CODES.HOLD_UNAVAILABLE, 'store_unavailable');

  it('skips holds already handled or gone, carries on past a refusal, keeps the refused items and refreshes once', async () => {
    // Arrange
    const events: string[] = [];
    const answers: Record<string, () => Promise<number>> = {
      a: () => Promise.resolve(1),
      b: () => Promise.reject(gone),
      c: () => Promise.reject(refused),
      d: () => Promise.reject(missing),
      e: () => Promise.resolve(2),
    };

    // Act
    const outcome = await runBulk(
      Object.keys(answers),
      (item) => {
        events.push(item);
        return answers[item]?.() ?? Promise.resolve(0);
      },
      () => {
        events.push('refresh');
      },
    );

    // Assert
    expect(events).toEqual(['a', 'b', 'c', 'd', 'e', 'refresh']);
    expect(outcome).toEqual({ total: 5, done: 2, count: 3, failed: ['c'], refusal: refused });
  });

  it('refreshes once even when every step fails', async () => {
    // Arrange
    let refreshes = 0;

    // Act
    const outcome = await runBulk(
      ['a', 'b'],
      () => Promise.reject(new TypeError('offline')),
      () => {
        refreshes += 1;
      },
    );

    // Assert
    expect(refreshes).toBe(1);
    expect(outcome.done).toBe(0);
    expect(outcome.failed).toEqual(['a', 'b']);
    expect(outcome.refusal).toBeInstanceOf(TypeError);
  });

  it('never ticks a row past the bulk cap one by one', () => {
    // Arrange
    const many = Array.from({ length: BULK_MAX + 1 }, (_, index) => orderOf(String(index)));
    const full = withAll(many, true);

    // Act
    const next = withToggled(full, String(BULK_MAX), true);

    // Assert
    expect(next.size).toBe(BULK_MAX);
    expect(withToggled(full, '0', false).size).toBe(BULK_MAX - 1);
  });

  it('builds the wilaya list once per language', () => {
    // Act / Assert
    expect(wilayaOptionsOf('en')).toBe(wilayaOptionsOf('fr-DZ'));
    expect(wilayaOptionsOf('ar')).toBe(wilayaOptionsOf('ar-DZ'));
    expect(wilayaOptionsOf('ar')).not.toBe(wilayaOptionsOf('en'));
  });
});
