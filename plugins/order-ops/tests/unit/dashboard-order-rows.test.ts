import { describe, expect, it } from 'vitest';
import type { OrderListRowDto } from '../../dashboard/dto';
import { type RowContext, orderRowViewOf } from '../../dashboard/model/order-row-view';
import { placeNameOf, tabCountOf } from '../../dashboard/model/order-list-view';

const ROW: OrderListRowDto = {
  id: '11',
  orderId: '21',
  orderNumber: 'A-1001',
  storeId: '1',
  status: 'Pending',
  customStatusId: null,
  isDuplicate: false,
  isLost: false,
  standing: null,
  buyerOrdersBefore: 0,
  assigneeId: null,
  wilayaCode: '16',
  communeOns: 1601,
  deliveryType: 'home',
  phoneE164: '+213555123456',
  customerName: 'Amine B.',
  itemCount: 2,
  total: 4500,
  collect: 4500,
  exchangeState: null,
  createdAt: '2026-12-01T09:30:00.000Z',
  scheduledAt: null,
};

const CONTEXT: RowContext = {
  wilayaNames: new Map([['16', 'Alger']]),
  communeNames: new Map([[1601, 'Bab El Oued']]),
  customStatuses: new Map([['7', { name: 'No answer x2', color: 'teal' }]]),
};

describe('orderRowViewOf', () => {
  it('reads the buyer, the place and the total of a plain pending order', () => {
    const view = orderRowViewOf(ROW, CONTEXT);

    expect(view).toMatchObject({
      number: 'A-1001',
      customerName: 'Amine B.',
      phone: '+213555123456',
      telHref: 'tel:+213555123456',
      wilaya: 'Alger',
      commune: 'Bab El Oued',
      itemCount: 2,
      total: 4500,
      delivery: 'home',
    });
  });

  it.each([
    ['Returned', false, 'order-ops.status-returned'],
    ['Returned', true, 'order-ops.status-returned-lost'],
    ['Cancelled', true, 'order-ops.status-canceled'],
  ])('says of a %s order whether its goods are lost (%s)', (status, isLost, labelId) => {
    expect(orderRowViewOf({ ...ROW, status, isLost }, CONTEXT).status.labelId).toBe(labelId);
  });

  it.each([
    ['pending', 'order-ops.exchange-collect', 0],
    ['due', 'order-ops.exchange-collected', 0],
    ['void', 'order-ops.exchange-void-cash', null],
  ] as const)('names the cash of a %s exchange by its settlement, not its status', (exchangeState, labelId, cash) => {
    const view = orderRowViewOf({ ...ROW, collect: 0, exchangeState, status: 'Cancelled' }, CONTEXT);

    expect(view).toMatchObject({ collect: cash, collectLabelId: labelId });
  });

  it.each([
    ['partly accepted', 'Delivered', null],
    ['returned by a buyer who paid the delivery', 'Returned', null],
    ['an exchange that came back with cash', 'Returned', 'void'],
  ] as const)('shows the cash collected on an order %s', (_case, status, exchangeState) => {
    const view = orderRowViewOf({ ...ROW, collect: 500, exchangeState, status }, CONTEXT);

    expect(view).toMatchObject({ collect: 500, collectLabelId: 'order-ops.exchange-collected' });
  });

  it('shows no cash line under the total of an order that collects it', () => {
    expect(orderRowViewOf(ROW, CONTEXT)).toMatchObject({ collect: null, collectLabelId: null });
  });

  it('marks an order whose buyer kept only a part of it', () => {
    expect(orderRowViewOf({ ...ROW, isPartlyAccepted: true }, CONTEXT).isPartlyAccepted).toBe(true);
    expect(orderRowViewOf(ROW, CONTEXT).isPartlyAccepted).toBe(false);
  });

  it('says that an order whose parcel came back or was lost brought in 0', () => {
    expect(orderRowViewOf({ ...ROW, status: 'Returned', collect: 0 }, CONTEXT)).toMatchObject({
      ...{ total: 4500, collect: 0, collectLabelId: 'order-ops.exchange-collected' },
    });
  });

  it('flags only the exceptions', () => {
    const plain = orderRowViewOf(ROW, CONTEXT);
    const flagged = orderRowViewOf({ ...ROW, buyerOrdersBefore: 3, isDuplicate: true, assigneeId: '9' }, CONTEXT);

    expect(plain).toMatchObject({ returning: null, isDuplicate: false, assigned: false });
    expect(flagged).toMatchObject({ returning: 3, isDuplicate: true, assigned: true });
  });

  it("flags a banned buyer from the server's standing and never an unlisted one (#525)", () => {
    const banned = orderRowViewOf({ ...ROW, standing: { isBanned: true, banReason: 'abusive' } }, CONTEXT);
    const clear = orderRowViewOf({ ...ROW, standing: { isBanned: false, banReason: null } }, CONTEXT);

    expect([banned.isBanned, clear.isBanned, orderRowViewOf(ROW, CONTEXT).isBanned]).toEqual([true, false, false]);
  });

  it('maps the cod_order state to the API status, label and colour', () => {
    const view = orderRowViewOf({ ...ROW, status: 'PartiallyShipped' }, CONTEXT);

    expect(view.status).toEqual({ labelId: 'order-ops.status-dispatched', customName: null, color: 'purple' });
  });

  it('lets a custom status replace the label with its own name and colour', () => {
    const view = orderRowViewOf({ ...ROW, status: 'Confirmed', customStatusId: '7' }, CONTEXT);

    expect(view.status).toEqual({ labelId: null, customName: 'No answer x2', color: 'teal' });
  });

  it('keeps the built-in label when the custom status is unknown (hidden or deleted)', () => {
    const view = orderRowViewOf({ ...ROW, customStatusId: '404' }, CONTEXT);

    expect(view.status.labelId).toBe('order-ops.status-pending');
  });

  it('shows an unknown state as its own text instead of failing the list', () => {
    const view = orderRowViewOf({ ...ROW, status: 'Mystery' }, CONTEXT);

    expect(view.status).toEqual({ labelId: null, customName: 'Mystery', color: 'gray' });
  });

  it('names the callback only for a scheduled order', () => {
    const scheduled = orderRowViewOf({ ...ROW, status: 'Scheduled', scheduledAt: '2026-12-08T10:00:00.000Z' }, CONTEXT);

    expect(scheduled.callbackAt).toBe('2026-12-08T10:00:00.000Z');
    expect(orderRowViewOf({ ...ROW, scheduledAt: '2026-12-08T10:00:00.000Z' }, CONTEXT).callbackAt).toBeNull();
  });

  it('falls back to the wilaya code and no commune before the names load', () => {
    const view = orderRowViewOf(ROW, { ...CONTEXT, wilayaNames: new Map(), communeNames: new Map() });

    expect(view).toMatchObject({ wilaya: '16', commune: null });
  });

  it('gives an order without a number a null number', () => {
    expect(orderRowViewOf({ ...ROW, orderNumber: null }, CONTEXT).number).toBeNull();
  });
});

describe('placeNameOf', () => {
  const place = { name: 'Alger', arabicName: 'الجزائر' };

  it('reads the Arabic name in an Arabic dashboard and the Latin one otherwise', () => {
    expect(placeNameOf(place, 'ar')).toBe('الجزائر');
    expect(placeNameOf(place, 'en')).toBe('Alger');
  });
});

describe('tabCountOf', () => {
  const counts = [
    { tab: 'all', count: 12, capped: false },
    { tab: 'to-confirm', count: 1000, capped: true },
  ] as const;

  it('finds a tab count and marks a capped one', () => {
    expect(tabCountOf(counts, 'all')).toEqual({ count: 12, capped: false });
    expect(tabCountOf(counts, 'to-confirm')).toEqual({ count: 1000, capped: true });
  });

  it('answers nothing for a tab not counted yet', () => {
    expect(tabCountOf(counts, 'ready')).toBeNull();
    expect(tabCountOf(undefined, 'all')).toBeNull();
  });
});
