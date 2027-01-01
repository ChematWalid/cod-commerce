import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXCHANGE_REASONS, exchangeErrorCodeOf, RETURN_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { errorMessageIdOf } from '../../dashboard/model/api-error';
import { EXCHANGE_REASON_MESSAGE_IDS } from '../../dashboard/model/return-messages';
import type { OrderForm } from '../../dashboard/order-create/model/form';
import { pricingOfExchangeQuote } from '../../dashboard/order-create/model/pricing';
import { typedQuantityOf } from '../../dashboard/order-create/model/quantity';
import { attemptOf } from '../../dashboard/order-create/model/refusal';
import { exchangeBodyOf } from '../../dashboard/order-create/model/requests';
import { exchangeMoneyLinesOf, orderExchangeMoneyOf } from '../../dashboard/order-detail/model/exchange-money';
import { goodsBackLinesOf, picksOf, suggestedPicksOf } from '../../dashboard/order-detail/model/goods-back';
import { chosenUnitsOf } from '../../dashboard/order-detail/model/line-picks';
import { dialogOfAction, menuItemsOf, orderMenuOf } from '../../dashboard/order-detail/model/menu';
import { timelineRowsOf } from '../../dashboard/order-detail/model/timeline';

const catalogue = (language: 'ar' | 'en'): string =>
  readFileSync(join(__dirname, `../../dashboard/i18n/${language}.po`), 'utf8');

const textOf = (po: string, id: string): string | undefined =>
  new RegExp(`msgid "${id}"\\nmsgstr "([^"]+)"`, 'u').exec(po)?.[1];

const RETURNABLE = {
  itemId: '1',
  componentId: null,
  pack: null,
  productId: '5',
  variantId: '11',
  label: 'Shoe',
  ordered: 3,
  left: 2,
  suggested: 1,
};

describe('order page menu for exchanges and returns', () => {
  it('lists the exchange the server allows and opens a return only while returnable answers ok', () => {
    const returnable = { status: 'ok' as const, takesAll: false, items: [RETURNABLE] };

    const menu = orderMenuOf(['exchange'], undefined, returnable);
    const waiting = orderMenuOf(['exchange'], undefined, { ...returnable, status: 'in-progress' });

    expect(menuItemsOf(menu.actions).map((item) => item.action)).toEqual(['exchange', 'open_return']);
    expect(menuItemsOf(waiting.actions).map((item) => item.action)).toEqual(['exchange']);
    expect(menu.blocked).toEqual({});
    expect(dialogOfAction('open_return')).toBe('goods-back');
    expect(dialogOfAction('exchange')).toBeUndefined();
  });

  it('keeps an ineligible exchange listed, with its reason', () => {
    const menu = orderMenuOf(['exchange'], { eligible: false, reason: 'carrier-unsupported' }, undefined);

    expect(menu.actions).toEqual(['exchange']);
    expect(menu.blocked).toEqual({ exchange: 'order-ops.exchange-reason-carrier-unsupported' });
  });
});

describe('exchange reason texts', () => {
  it.each(EXCHANGE_REASONS)('says in Arabic and English why %s, for the menu and a refused POST', (reason) => {
    const id = EXCHANGE_REASON_MESSAGE_IDS[reason];

    const refused = errorMessageIdOf({ status: 409, code: exchangeErrorCodeOf(reason) });

    expect(refused).toBe(id);
    expect(textOf(catalogue('en'), id)).toBeDefined();
    expect(textOf(catalogue('ar'), id)).toMatch(/\p{Script=Arabic}/u);
  });

  it.each([
    'INVALID_INPUT',
    'NOT_FOUND',
    'NOT_DELIVERED',
    'IN_PROGRESS',
    'UNITS_EXCEEDED',
    'PACK_PRODUCT_REQUIRED',
  ] as const)('has its own sentence for %s', (name) => {
    const id = errorMessageIdOf({ status: 409, code: RETURN_ERROR_CODES[name] });

    expect(id).not.toBe('order-ops.error-generic');
    expect(textOf(catalogue('ar'), id)).toBeDefined();
  });
});

describe('return refusal texts', () => {
  it.each([
    ['order-ops.returns-invalid-input', 'Reload the page', 'أعيدوا تحميل الصفحة'],
    ['order-ops.returns-not-found', 'open it again', 'افتحوه من جديد'],
  ])('says what to do next for %s', (id, english, arabic) => {
    expect(textOf(catalogue('en'), id)).toContain(english);
    expect(textOf(catalogue('ar'), id)).toContain(arabic);
  });
});

describe('exchange money wording', () => {
  const money = { credit: 3000, collect: 0, owed: 500 };
  const labelsOf = (state: 'pending' | 'due' | 'void') =>
    exchangeMoneyLinesOf({ ...money, state }).rows.map((row) => row.labelId);

  it('words what is owed by whether the exchange was delivered', () => {
    expect(labelsOf('pending')).toContain('order-ops.exchange-owed-pending');
    expect(labelsOf('due')).toContain('order-ops.exchange-owed-due');
  });

  it('says "to collect" until delivery and "collected" once the parcel ended', () => {
    expect(labelsOf('pending')).toContain('order-ops.exchange-collect');
    expect(labelsOf('due')).toContain('order-ops.exchange-collected');
    expect(textOf(catalogue('en'), 'order-ops.exchange-collected')).toBe('Collected');
    expect(textOf(catalogue('ar'), 'order-ops.exchange-collected')).toBe('المُحصَّل');
  });

  it('asks for nothing when the exchange did not happen', () => {
    const lines = exchangeMoneyLinesOf({ ...money, state: 'void' });

    expect(lines).toEqual({ rows: [], noteId: 'order-ops.exchange-void' });
  });

  it('says what the buyer paid on an exchange that came back (issue 811)', () => {
    const lines = exchangeMoneyLinesOf({ ...money, state: 'void', paidOnReturn: 500 });

    expect(lines).toEqual({
      rows: [{ labelId: 'order-ops.paid-on-return', amount: 500 }],
      noteId: 'order-ops.exchange-void-paid',
    });
    for (const id of ['order-ops.paid-on-return', 'order-ops.exchange-void-paid']) {
      expect(textOf(catalogue('en'), id)).toBeDefined();
      expect(textOf(catalogue('ar'), id)).toMatch(/\p{Script=Arabic}/u);
    }
  });

  it('says what was paid on an exchange that came back, also when it is its whole total', () => {
    const exchange = {
      ...{ ofOrderId: '1', siblingOrderId: null, conflictWith: null },
      money: { credit: 3_000, collect: 0, owed: 0, state: 'void' },
    } as const;
    const acceptance = { acceptanceId: '78', kind: 'paid-on-return', cash: 3_500 } as const;

    expect(orderExchangeMoneyOf({ exchange, acceptance })?.paidOnReturn).toBe(3_500);
    expect(orderExchangeMoneyOf({ exchange, acceptance: null })?.paidOnReturn).toBeNull();
    expect(orderExchangeMoneyOf({ exchange: null, acceptance: null })).toBeNull();
  });

  it('shows no amount to give back when nothing is owed', () => {
    const { rows } = exchangeMoneyLinesOf({ credit: 3000, collect: 1400, owed: 0, state: 'due' });

    expect(rows).toEqual([
      { labelId: 'order-ops.exchange-credit', amount: 3000 },
      { labelId: 'order-ops.exchange-collected', amount: 1400 },
    ]);
  });
});

describe('exchange form state', () => {
  const lines = goodsBackLinesOf([RETURNABLE, { ...RETURNABLE, itemId: '2', left: 0, suggested: 0 }]);

  it('sends only the chosen units, never more than can come back', () => {
    expect(chosenUnitsOf(lines, {})).toEqual([]);
    expect(chosenUnitsOf(lines, { '1': 9, '2': 1 })).toEqual([{ itemId: '1', componentId: null, quantity: 2 }]);
  });

  it('offers each product of a pack apart, with the pack it is in, and sends the one that was chosen', () => {
    const contents = [
      { variantId: '31', label: 'Shirt', quantity: 1 },
      { variantId: '41', label: 'Cap', quantity: 1 },
    ];
    const pack = { variantId: '90', label: 'Summer pack', packs: 1, contents };
    const shirt = { ...RETURNABLE, itemId: '7', componentId: '71', pack, label: 'Shirt' };
    const cap = { ...shirt, componentId: '72', label: 'Cap', suggested: 0 };

    const packed = goodsBackLinesOf([shirt, cap]);

    expect(packed).toMatchObject([
      { id: '71', label: 'Shirt', pack },
      { id: '72', label: 'Cap', pack },
    ]);
    expect(chosenUnitsOf(packed, { '72': 1 })).toEqual([{ itemId: '7', componentId: '72', quantity: 1 }]);
    expect(suggestedPicksOf([shirt, cap])).toEqual({ '71': 1 });
  });

  it('fills in the goods a refused exchange was to bring back', () => {
    expect(suggestedPicksOf([RETURNABLE])).toEqual({ '1': 1 });
  });

  it("shows the server's units over what was touched when the server takes them all", () => {
    const view = { status: 'ok' as const, items: [RETURNABLE] };

    expect(picksOf({ ...view, takesAll: true }, { '1': 0 })).toEqual({ '1': 1 });
    expect(picksOf({ ...view, takesAll: false }, { '1': 2 })).toEqual({ '1': 2 });
    expect(picksOf(undefined, null)).toEqual({});
  });

  it.each([
    ['3', 3],
    ['\u0663', 3],
    ['\u06f1\u06f2', 12],
    ['1.5', null],
    ['', null],
    ['1000', null],
  ])('reads the typed quantity %j as %s', (typed, quantity) => {
    expect(typedQuantityOf(typed)).toBe(quantity);
  });

  it("posts the server's quoted total and credit, and keeps them with the quote", () => {
    const form: OrderForm = {
      name: 'Amina',
      phone: '+213551234567',
      wilayaCode: '16',
      communeOns: '1601',
      deliveryType: 'home',
      address: '',
      note: '',
      lines: [],
      shippingOverride: '',
    };
    const quote = { goods: 5000, shipping: 400, discounts: 0, total: 5400, credit: 3000, collect: 2400, owed: 0 };
    const priced = pricingOfExchangeQuote({ ...quote, lineProblems: [], deliveryPriced: true }, []);

    const body = exchangeBodyOf(form, [{ itemId: '1', componentId: null, quantity: 1 }], { total: 5400, credit: 3000 });

    expect(body).toMatchObject({ returned: [{ itemId: '1', quantity: 1 }], total: 5400, credit: 3000 });
    expect(priced.amounts).toEqual({ credit: 3000, collect: 2400, owed: 0 });
  });

  it('keeps one idempotency key while the body is the same and takes a new one when it changes', () => {
    let count = 0;
    const newKey = (): string => `key-${String(++count)}`;

    const first = attemptOf(null, 'a', newKey);
    const again = attemptOf(first, 'a', newKey);
    const changed = attemptOf(again, 'b', newKey);

    expect([first.key, again.key, changed.key]).toEqual(['key-1', 'key-1', 'key-2']);
  });
});

describe('exchange timeline rows', () => {
  const event = {
    at: '2026-12-05T10:00:00Z',
    kind: 'exchange',
    from: null,
    to: null,
    actorKind: 'system',
    actorId: null,
    changedFields: [],
    diff: null,
    mergedWith: null,
  };

  it('links the other order, and warns when its return could not be reopened', () => {
    const rows = timelineRowsOf({
      statusHistory: [],
      events: [
        { ...event, exchangeWith: '12', exchangeCode: null },
        { ...event, at: '2026-12-05T11:00:00Z', exchangeWith: '12', exchangeCode: 'return-not-reopened' },
        { ...event, at: '2026-12-05T12:00:00Z', kind: 'return' },
      ],
    });

    expect(rows.map((row) => [row.kindId, row.otherOrderId])).toEqual([
      ['order-ops.event-return', null],
      ['order-ops.event-exchange-conflict', '12'],
      ['order-ops.event-exchange', '12'],
    ]);
  });

  it.each(['en', 'ar'] as const)('has words in %s for a row that says what the buyer kept', (language) => {
    const [row] = timelineRowsOf({ statusHistory: [], events: [{ ...event, kind: 'acceptance' }] });

    expect(row?.kindId).toBe('order-ops.event-acceptance');
    expect(textOf(catalogue(language), row?.kindId ?? '')).toBeTruthy();
  });

  it.each([
    ['open', 'order-ops.event-return-open'],
    ['processed', 'order-ops.event-return-processed'],
    ['void', 'order-ops.event-return-void'],
    ['paid-first', 'order-ops.event-return-paid-first'],
    ['refused-first', 'order-ops.event-return-refused-first'],
    ['lost', 'order-ops.event-return'],
    [null, 'order-ops.event-return'],
  ])('words a return row in the state %s', (returnState, kindId) => {
    const rows = timelineRowsOf({ statusHistory: [], events: [{ ...event, kind: 'return', returnState }] });

    expect(rows.map((row) => row.kindId)).toEqual([kindId]);
    expect(textOf(catalogue('en'), kindId)).toBeDefined();
    expect(textOf(catalogue('ar'), kindId)).toMatch(/\p{Script=Arabic}/u);
  });
});
