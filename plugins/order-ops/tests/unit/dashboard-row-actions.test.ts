import { describe, expect, it } from 'vitest';
import type { OrderActionResultDto, OrderListPageDto, OrderListRowDto } from '../../dashboard/dto';
import { SHOWN_ERROR_CODES, errorMessageIdOf, FORBIDDEN_MESSAGE_ID } from '../../dashboard/model/api-error';
import { cancelFormMissing, noteOf } from '../../dashboard/model/cancel-form';
import { scheduleBoundsOf, scheduleDateOf } from '../../dashboard/model/schedule-input';
import {
  isMergeResult,
  mergeToastValuesOf,
  pageWithResult,
  patchedRowOf,
  requestOf,
  rowActionPlanOf,
} from '../../dashboard/model/row-actions';

const ALL = new Set(['orders.confirm', 'orders.cancel', 'orders.schedule', 'orders.edit', 'orders.items.edit']);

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

const RESULT: OrderActionResultDto = {
  id: '11',
  status: 'confirmed',
  customStatus: null,
  scheduledAt: null,
  warnings: [],
};

describe('rowActionPlanOf', () => {
  it('offers a pending order confirm, schedule, cancel and a custom status', () => {
    expect(rowActionPlanOf('Pending', ALL)).toEqual({
      confirm: true,
      schedule: true,
      cancel: true,
      restore: false,
      setStatus: true,
      merge: false,
    });
  });

  it('offers a cancelled order only its restore (and not a custom status)', () => {
    expect(rowActionPlanOf('Cancelled', ALL)).toEqual({
      confirm: false,
      schedule: false,
      cancel: false,
      restore: true,
      setStatus: false,
      merge: false,
    });
  });

  it('offers a confirmed order no confirm and a scheduled one no schedule', () => {
    expect(rowActionPlanOf('Confirmed', ALL)).toMatchObject({ confirm: false, schedule: false, cancel: true });
    expect(rowActionPlanOf('Scheduled', ALL)).toMatchObject({ confirm: true, schedule: false, cancel: true });
  });

  it('offers a delivered order no move, and an unknown state nothing', () => {
    expect(rowActionPlanOf('Delivered', ALL)).toMatchObject({
      confirm: false,
      schedule: false,
      cancel: false,
      restore: false,
    });
    expect(Object.values(rowActionPlanOf('Nope', ALL))).toEqual([false, false, false, false, false, false]);
  });

  it('hides what the caller does not hold', () => {
    expect(rowActionPlanOf('Pending', new Set(['orders.confirm']))).toEqual({
      confirm: true,
      schedule: false,
      cancel: false,
      restore: false,
      setStatus: false,
      merge: false,
    });
  });

  it('offers merge only on a pending duplicate to a caller who may change products and cancel', () => {
    expect(rowActionPlanOf('Pending', ALL, true).merge).toBe(true);
    expect(rowActionPlanOf('Pending', ALL, false).merge).toBe(false);
    expect(rowActionPlanOf('Confirmed', ALL, true).merge).toBe(false);
    expect(rowActionPlanOf('Pending', new Set(['orders.edit', 'orders.cancel']), true).merge).toBe(false);
    expect(rowActionPlanOf('Pending', new Set(['orders.items.edit']), true).merge).toBe(false);
  });
});

describe('requestOf', () => {
  it('maps each job to its P4.S1 route', () => {
    expect(requestOf('11', { kind: 'confirm', hasSeenWarnings: false })).toEqual({
      method: 'POST',
      path: '/orders/confirm/11',
      body: undefined,
    });
    expect(requestOf('11', { kind: 'cancel', cancelReasonId: '3', note: 'n' })).toEqual({
      method: 'POST',
      path: '/orders/cancel/11',
      body: { cancelReasonId: '3', note: 'n' },
    });
    expect(requestOf('11', { kind: 'cancel', neverSentParcelIds: ['5'] }).body).toEqual({ neverSentParcelIds: ['5'] });
    expect(requestOf('11', { kind: 'schedule', scheduleDate: '2027-01-01T10:00:00.000Z' })).toMatchObject({
      path: '/orders/schedule/11',
      body: { scheduleDate: '2027-01-01T10:00:00.000Z' },
    });
    expect(requestOf('11', { kind: 'merge' })).toEqual({ method: 'POST', path: '/orders/11/merge', body: undefined });
    expect(requestOf('11', { kind: 'status', status: 'pending' })).toEqual({
      method: 'PATCH',
      path: '/orders/11',
      body: { status: 'pending' },
    });
  });
});

describe('patching the list with an action result', () => {
  it('moves the row to the new state, with its custom status and callback time', () => {
    const scheduled = { ...RESULT, status: 'scheduled', scheduledAt: '2027-01-01T10:00:00.000Z' } as const;
    const custom = {
      ...RESULT,
      status: 'pending',
      customStatus: { id: '7', name: 'No answer', color: 'teal' },
    } as const;

    expect(patchedRowOf(ROW, RESULT)).toMatchObject({ status: 'Confirmed', customStatusId: null });
    expect(patchedRowOf(ROW, scheduled)).toMatchObject({ status: 'Scheduled', scheduledAt: scheduled.scheduledAt });
    expect(patchedRowOf(ROW, custom)).toMatchObject({ status: 'Pending', customStatusId: '7' });
  });

  it('replaces only the named row of a page, and leaves a page without it as it is', () => {
    const other = { ...ROW, id: '12' };
    const page: OrderListPageDto = {
      items: [ROW, other],
      pageInfo: { startCursor: null, endCursor: null, hasNextPage: false, hasPreviousPage: false },
    };

    const next = pageWithResult(page, RESULT);

    expect(next.items.map((row) => row.status)).toEqual(['Confirmed', 'Pending']);
    expect(pageWithResult(page, { ...RESULT, id: '99' })).toBe(page);
  });
});

describe('the merge answer', () => {
  const merged = {
    keptId: '11',
    keptNumber: 'A-1001',
    mergedId: '12',
    mergedNumber: 'A-1002',
    preview: { after: { total: 9000 } },
  };

  it('tells a merge answer from an action result', () => {
    expect(isMergeResult(merged as never)).toBe(true);
    expect(isMergeResult(RESULT)).toBe(false);
  });

  it('names both order numbers as left-to-right runs and the new total', () => {
    const values = mergeToastValuesOf(merged as never, 'en');

    expect(values['kept']).toBe('\u2066A-1001\u2069');
    expect(values['merged']).toBe('\u2066A-1002\u2069');
    expect(values['total']).toMatch(/^\u2066.*9,000.*\u2069$/);
  });
});

describe('the message of a refused action', () => {
  it('reads the stable code of a REST refusal and a 403 as forbidden', () => {
    expect(errorMessageIdOf({ status: 409, code: 'order-ops.illegal-transition' })).toBe(
      'order-ops.illegal-transition',
    );
    expect(errorMessageIdOf({ status: 403, code: undefined })).toBe(FORBIDDEN_MESSAGE_ID);
  });

  it('shows every code an order action can answer', () => {
    expect(SHOWN_ERROR_CODES).toEqual(
      expect.arrayContaining([
        'order-ops.illegal-transition',
        'order-ops.order-not-found',
        'order-ops.confirm-blocked',
        'order-ops.cancel-reason-required',
        'order-ops.cancel-note-required',
        'order-ops.cancel-reason-archived',
        'order-ops.restore-out-of-stock',
        'order-ops.restore-lines-cancelled',
        'order-ops.cancel-fulfilment-first',
        'order-ops.move-conflict',
        'order-ops.order-status-unknown',
        'order-ops.order-merge-no-twin',
        'order-ops.order-merge-not-pending',
        'order-ops.order-total-changed',
      ]),
    );
  });
});

describe('the cancel dialog', () => {
  const asks = { askForNote: true };
  const plain = { askForNote: false };

  it('waits for a reason when the business requires one and has some', () => {
    expect(cancelFormMissing({ required: true, hasReasons: true, chosen: undefined, note: '' })).toBe(true);
    expect(cancelFormMissing({ required: true, hasReasons: false, chosen: undefined, note: '' })).toBe(false);
    expect(cancelFormMissing({ required: false, hasReasons: true, chosen: undefined, note: '' })).toBe(false);
  });

  it('waits for a note when the chosen reason asks for one', () => {
    expect(cancelFormMissing({ required: true, hasReasons: true, chosen: asks, note: '  ' })).toBe(true);
    expect(cancelFormMissing({ required: true, hasReasons: true, chosen: asks, note: 'called twice' })).toBe(false);
  });

  it('sends a trimmed note only for a reason that asks for one', () => {
    expect(noteOf(asks, ' called twice ')).toBe('called twice');
    expect(noteOf(plain, 'left over')).toBeUndefined();
    expect(noteOf(undefined, 'left over')).toBeUndefined();
  });
});

describe('the callback date', () => {
  const now = new Date('2026-12-05T10:00:00.000Z');

  it('reads a future local time as its ISO instant', () => {
    expect(scheduleDateOf('2027-01-01T10:00', now)).toBe(new Date('2027-01-01T10:00').toISOString());
  });

  it('refuses nothing, a past time and a time beyond a year', () => {
    expect(scheduleDateOf('', now)).toBeNull();
    expect(scheduleDateOf('2026-12-04T10:00', now)).toBeNull();
    expect(scheduleDateOf('2028-12-04T10:00', now)).toBeNull();
  });

  it('bounds the input from now to a year on', () => {
    const { min, max } = scheduleBoundsOf(now);

    expect(min < max).toBe(true);
    expect(min).toMatch(/^2026-12-0[45]T\d\d:\d\d$/);
  });
});
