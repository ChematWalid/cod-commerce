import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isolateName, ORDER_DETAIL_ACTIONS, SPAM_BLOCK_REASONS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CustomFieldDefinitionDto, OrderDetailDto } from '../../dashboard/order-detail/dto';
import {
  canEditContact,
  communeNameOf,
  historyCountsOf,
  banTargetOf,
  BAN_REASON_LABEL_IDS,
  showsBan,
  showsHistory,
  wilayaNameOf,
} from '../../dashboard/order-detail/model/buyer';
import { changedValuesOf, missingLabelsOf, numberFieldsValid } from '../../dashboard/order-detail/model/custom-fields';
import { durationPartsOf } from '../../dashboard/order-detail/model/duration';
import { cancelFormErrors, contactFormErrors, discountFormErrors } from '../../dashboard/order-detail/model/forms';
import { MENU_ITEMS, menuItemsOf } from '../../dashboard/order-detail/model/menu';
import { DELIVERY_PILLS, PAYMENT_PILLS, pillOf, STATUS_PILLS } from '../../dashboard/order-detail/model/pills';
import { timelineRowsOf } from '../../dashboard/order-detail/model/timeline';

const ORDER: OrderDetailDto = {
  id: '10',
  storeId: '3',
  orderNumber: '1001',
  createdAt: '2026-12-05T10:00:00.000Z',
  status: 'pending',
  customStatus: null,
  isSpam: false,
  scheduledAt: null,
  confirmedAt: null,
  pills: { delivery: 'not_shipped', payment: 'pending' },
  items: [],
  totals: { subtotal: 5000, shipping: 400, shippingPriceSource: 'quote', discountTotal: 0, total: 5400, itemCount: 1 },
  discounts: [],
  buyer: {
    name: 'Amina',
    phone: '+213551234567',
    wilayaCode: '16',
    communeOns: '1601',
    communeName: { name: 'Alger Centre', arabicName: 'الجزائر الوسطى' },
    address: null,
    deliveryType: 'home',
    note: null,
  },
  standing: null,
  assigneeId: null,
  carrierAccountId: null,
  assignment: { how: null, reason: null, ruleId: null, hops: 0, flagged: false, assignedAt: null, history: [] },
  source: { channel: 'storefront', source: '' },
  customFields: { values: {}, missingFields: [] },
  people: [],
  allowedActions: ['confirm', 'edit', 'cancel'],
  editable: true,
  editReach: 'all',
  awaitsParcelAnswer: false,
  paymentEditable: true,
  capabilities: { ban: false },
};

const FIELD = (key: string, kind: string, required = false): CustomFieldDefinitionDto => ({
  key,
  label: { ar: `${key}-ar`, en: `${key}-en` },
  kind,
  options: kind === 'choice' ? ['a', 'b'] : null,
  required,
  active: true,
  sortOrder: 0,
});

describe('order page more-actions menu', () => {
  it('lists only the actions the server allows, in menu order', () => {
    const items = menuItemsOf(['cancel', 'schedule', 'confirm', 'edit']);

    expect(items.map((item) => item.action)).toEqual(['schedule', 'cancel']);
  });

  it('never lists confirm or edit, which are header buttons', () => {
    const everything = menuItemsOf(ORDER_DETAIL_ACTIONS);

    expect(everything.map((item) => item.action)).not.toContain('confirm');
    expect(everything.map((item) => item.action)).not.toContain('edit');
  });

  it('lists nothing when the server allows nothing', () => {
    expect(menuItemsOf([])).toEqual([]);
  });

  it('gives every menu row a message id', () => {
    expect(MENU_ITEMS.every((item) => item.labelId.startsWith('order-ops.action-'))).toBe(true);
  });
});

describe('order page buyer rules', () => {
  it('hides everything that needs the phone on a masked order', () => {
    const masked = { ...ORDER, buyer: { ...ORDER.buyer, phone: null } };

    expect(canEditContact(masked)).toBe(false);
    expect(showsHistory(masked)).toBe(false);
  });

  it('offers contact edit and history on an unmasked order the caller may edit', () => {
    expect(canEditContact(ORDER)).toBe(true);
    expect(showsHistory(ORDER)).toBe(true);
    expect(canEditContact({ ...ORDER, allowedActions: ['confirm'] })).toBe(false);
  });

  it('shows Ban only when the server capability is on', () => {
    expect(showsBan(ORDER)).toBe(false);
    expect(showsBan({ ...ORDER, capabilities: { ban: true } })).toBe(true);
  });

  it('opens the block dialog on the customer the server names, only while the Ban capability is on (#525)', () => {
    const standing = { isBanned: false, banReason: null, customerId: '7001' };
    expect(banTargetOf({ ...ORDER, standing })).toBeNull();
    expect(banTargetOf({ ...ORDER, standing, capabilities: { ban: true } })).toBe('7001');
    expect(banTargetOf({ ...ORDER, standing: null, capabilities: { ban: true } })).toBeNull();
  });

  it('words every reason spam knows, so a banned buyer never shows a bare code', () => {
    expect(Object.keys(BAN_REASON_LABEL_IDS).sort()).toEqual([...SPAM_BLOCK_REASONS].sort());
  });

  it('writes the history as three counts', () => {
    const counts = historyCountsOf({ orders: 4, delivered: 3, returned: 1, cancelled: 0 });

    expect(counts.map((entry) => entry.values.count)).toEqual([4, 3, 1]);
  });

  it.each([
    ['en', 0, '0 orders'],
    ['en', 1, '1 order'],
    ['en', 2, '2 orders'],
    ['en', 11, '11 orders'],
    ['ar', 0, 'لا طلبات'],
    ['ar', 1, 'طلب واحد'],
    ['ar', 2, 'طلبان'],
    ['ar', 11, '11 طلبًا'],
  ] as const)('words the %s order count %i with its plural form (issue 707)', (language, count, expected) => {
    const [orders] = historyCountsOf({ orders: count, delivered: 0, returned: 0, cancelled: 0 });
    const form = count === 0 && language === 'ar' ? 'zero' : new Intl.PluralRules(language).select(count);
    const catalogue = readFileSync(join(__dirname, `../../dashboard/i18n/${language}.po`), 'utf8');
    const message = /msgid "order-ops\.history-orders"\nmsgstr "(.*)"/u.exec(catalogue)?.[1] ?? '';
    const branch = new RegExp(`${form} \\{((?:\\{number\\}|[^{}])*)\\}`, 'u').exec(message)?.[1] ?? '';

    expect(branch.replace('{number}', orders?.values.number ?? '')).toBe(
      expected.replace(String(count), isolateName(String(count))),
    );
  });

  it('names the commune in the display language, and gives none when geo does not know it', () => {
    expect([communeNameOf(ORDER.buyer, 'ar'), communeNameOf(ORDER.buyer, 'en')]).toEqual([
      'الجزائر الوسطى',
      'Alger Centre',
    ]);
    expect(communeNameOf({ ...ORDER.buyer, communeName: null }, 'en')).toBeNull();
  });

  it('names a wilaya in the display language and falls back to its code', () => {
    expect(wilayaNameOf('16', 'ar')).not.toBe('16');
    expect(wilayaNameOf('16', 'en')).toBe('Alger');
    expect(wilayaNameOf('99', 'en')).toBe('99');
  });
});

describe('order page custom fields', () => {
  it('names the missing fields in the display language, a key without a definition as itself', () => {
    const fields = [FIELD('color', 'text', true)];

    expect(missingLabelsOf(fields, ['color', 'size'], 'ar')).toEqual(['color-ar', 'size']);
    expect(missingLabelsOf(fields, ['color'], 'en')).toEqual(['color-en']);
  });

  it('sends only what the member changed, numbers as numbers and an emptied field as empty', () => {
    const fields = [
      FIELD('note', 'text'),
      FIELD('weight', 'number'),
      FIELD('size', 'text'),
      FIELD('untouched', 'text'),
    ];
    const stored = { note: 'before', weight: 1, size: 'M', untouched: 'as read' };

    expect(changedValuesOf(fields, stored, { note: ' hi ', weight: '2.5', size: '  ' })).toEqual({
      note: 'hi',
      weight: 2.5,
      size: '',
    });
    expect(changedValuesOf(fields, stored, { note: 'before', weight: '1' })).toEqual({});
  });

  it('refuses a number field that holds text', () => {
    const fields = [FIELD('weight', 'number')];

    expect(numberFieldsValid(fields, { weight: 'abc' })).toBe(false);
    expect(numberFieldsValid(fields, { weight: '' })).toBe(true);
  });
});

describe('order page forms', () => {
  it('asks for a reason only when the business requires one, and a note only when the reason asks', () => {
    const none = { reasonId: '', note: '' };

    expect(cancelFormErrors(none, { reasonRequired: true, noteAsked: false })).toEqual(new Set(['reason']));
    expect(cancelFormErrors(none, { reasonRequired: false, noteAsked: false })).toEqual(new Set());
    expect(cancelFormErrors({ reasonId: '1', note: ' ' }, { reasonRequired: true, noteAsked: true })).toEqual(
      new Set(['note']),
    );
  });

  it('wants a whole positive amount and a reason for a discount', () => {
    expect(discountFormErrors({ amount: '0', note: 'x' })).toEqual(new Set(['amount']));
    expect(discountFormErrors({ amount: '12.5', note: '' })).toEqual(new Set(['amount', 'note']));
    expect(discountFormErrors({ amount: '300', note: 'loyal buyer' })).toEqual(new Set());
  });

  it('wants a name and a phone for a contact edit', () => {
    expect(contactFormErrors({ name: ' ', phone: '', address: '' })).toEqual(new Set(['name', 'phone']));
  });
});

describe('order page pills and timeline', () => {
  it('has a pill for every status, parcel and payment name, and a neutral one for an unknown name', () => {
    expect(pillOf(STATUS_PILLS, 'delivered').labelId).toBe('order-ops.status-delivered');
    expect(pillOf(DELIVERY_PILLS, 'in_transit').labelId).toBe('order-ops.delivery-in-transit');
    expect(pillOf(PAYMENT_PILLS, 'collected').labelId).toBe('order-ops.payment-collected');
    expect(pillOf(STATUS_PILLS, 'toString').labelId).toBe('order-ops.status-unknown');
  });

  it('writes a stage length as its two largest units', () => {
    const minute = 60_000;

    expect(durationPartsOf(30_000)).toEqual([]);
    expect(durationPartsOf(5 * minute).map((part) => part.count)).toEqual([5]);
    expect(durationPartsOf((26 * 60 + 5) * minute).map((part) => part.count)).toEqual([1, 2]);
  });

  it('lists timeline rows newest first, a merge link as its own sentence, keeping only the field names it has words for', () => {
    const rows = timelineRowsOf({
      statusHistory: [],
      events: [
        {
          at: '2026-12-05T10:00:00Z',
          kind: 'status',
          from: null,
          to: 'pending',
          actorKind: 'system',
          actorId: null,
          changedFields: [],
          diff: null,
          mergedWith: null,
        },
        {
          at: '2026-12-05T11:00:00Z',
          kind: 'edit',
          from: null,
          to: null,
          actorKind: 'staff',
          actorId: '7',
          changedFields: ['items', 'unknownField'],
          diff: { totalBefore: 5000, totalAfter: 6000, contentsChanged: ['90'] },
          mergedWith: null,
          note: 'Lost by the driver',
          atLastCount: [
            { name: 'Shirt', wasBack: true },
            { name: 'Cap', wasBack: false },
          ],
        },
        {
          at: '2026-12-05T12:00:00Z',
          kind: 'edit',
          from: null,
          to: null,
          actorKind: 'staff',
          actorId: '7',
          changedFields: [],
          diff: null,
          mergedWith: '12',
        },
      ],
    });

    expect(rows.map((row) => row.kindId)).toEqual([
      'order-ops.event-merged',
      'order-ops.event-edit',
      'order-ops.event-status',
    ]);
    expect(rows.map((row) => row.otherOrderId)).toEqual(['12', null, null]);
    expect(rows[1]?.fieldIds).toEqual(['order-ops.changed-items', 'order-ops.changed-contents']);
    expect(rows[1]?.total).toEqual({ before: 5000, after: 6000 });
    expect(rows[1]?.atLastCount.map(({ id }) => id)).toEqual([
      'order-ops.goods-back-before-count',
      'order-ops.goods-back-after-count',
    ]);
    expect(rows.map((row) => row.note)).toEqual([null, 'Lost by the driver', null]);
  });
});
