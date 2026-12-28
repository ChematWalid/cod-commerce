import { bulkStatusBodySchema, ORDER_BULK_MAX, orderExportBodySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { errorMessageIdOf } from '../../dashboard/model/api-error';
import { bulkBodyOf, bulkSummaryOf, fitsBulk } from '../../dashboard/model/bulk-status';
import { DEFAULT_EXPORT_CHOICE, exportBodyOf, isExportPending } from '../../dashboard/model/order-export';
import {
  emptySelection,
  pageSelectionState,
  selectedOn,
  selectionWithin,
  toggleOrder,
  togglePage,
} from '../../dashboard/model/order-selection';

const IDS = ['1111111111111111111', '1111111111111111112', '1111111111111111113'];

describe('the selection', () => {
  it('ticks and unticks one order, listing it once', () => {
    const ticked = toggleOrder(toggleOrder(emptySelection('k'), 'a', true), 'a', true);

    expect(ticked.ids).toEqual(['a']);
    expect(toggleOrder(ticked, 'a', false).ids).toEqual([]);
  });

  it('ticks the whole page, and reads the header state from it', () => {
    const page = ['a', 'b', 'c'];

    expect(pageSelectionState(emptySelection('k'), page)).toBe('none');
    expect(pageSelectionState(toggleOrder(emptySelection('k'), 'b', true), page)).toBe('some');
    expect(pageSelectionState(togglePage(emptySelection('k'), page, true), page)).toBe('all');
    expect(togglePage(togglePage(emptySelection('k'), page, true), page, false).ids).toEqual([]);
    expect(pageSelectionState(emptySelection('k'), [])).toBe('none');
  });

  it('starts empty on another list, and keeps its ticks on the same one', () => {
    const ticked = toggleOrder(emptySelection('page-1'), 'a', true);

    expect(selectionWithin(ticked, 'page-1')).toBe(ticked);
    expect(selectionWithin(ticked, 'page-2')).toEqual(emptySelection('page-2'));
  });

  it('keeps only the ticked orders still on the page, in page order', () => {
    const ticked = togglePage(emptySelection('k'), ['b', 'a', 'gone'], true);

    expect(selectedOn(ticked, ['a', 'b', 'c'])).toEqual(['a', 'b']);
  });
});

describe('a bulk status change', () => {
  it('builds a body the API schema accepts, with a reason and note only for a cancel', () => {
    const confirm = bulkBodyOf({ ids: IDS, status: 'confirmed', cancelReasonId: '9', note: 'x' });
    const cancel = bulkBodyOf({ ids: IDS, status: 'canceled', cancelReasonId: '1111111111111111119' });

    expect(bulkStatusBodySchema.safeParse(confirm).success).toBe(true);
    expect(confirm).toEqual({ ids: IDS, status: 'confirmed' });
    expect(bulkStatusBodySchema.safeParse(cancel).success).toBe(true);
  });

  it('fits one to the bulk maximum of orders', () => {
    expect(fitsBulk(0)).toBe(false);
    expect(fitsBulk(ORDER_BULK_MAX)).toBe(true);
    expect(fitsBulk(ORDER_BULK_MAX + 1)).toBe(false);
  });

  it('counts the orders changed and lists each refusal with its code', () => {
    const summary = bulkSummaryOf([
      { id: 'a', ok: true },
      { id: 'b', ok: false, code: 'order-ops.illegal-transition' },
      { id: 'c', ok: false },
    ]);

    expect(summary).toEqual({
      changed: 1,
      refused: [
        { id: 'b', code: 'order-ops.illegal-transition' },
        { id: 'c', code: undefined },
      ],
      warned: [],
    });
  });

  it('words each refused order from its code', () => {
    expect(errorMessageIdOf({ code: 'order-ops.order-not-found' })).toBe('order-ops.order-not-found');
  });
});

describe('an orders export', () => {
  it('sends the store, the choices and the list state the API schema accepts', () => {
    const body = exportBodyOf('1111111111111111111', { tab: 'ready', q: 'amine' }, DEFAULT_EXPORT_CHOICE, ['5']);

    expect(orderExportBodySchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ query: { tab: 'ready', q: 'amine' } });
    expect(body).not.toHaveProperty('query.ids');
  });

  it('sends this page as the ids it shows', () => {
    const choice = { ...DEFAULT_EXPORT_CHOICE, scope: 'page' } as const;

    const body = exportBodyOf('1111111111111111111', { tab: 'ready', after: 'c' }, choice, ['5', '6']);

    expect(orderExportBodySchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ scope: 'page', query: { tab: 'ready', ids: ['5', '6'] } });
  });

  it('keeps asking while the file is being written', () => {
    expect(isExportPending('queued')).toBe(true);
    expect(isExportPending('running')).toBe(true);
    expect(isExportPending('done')).toBe(false);
    expect(isExportPending('failed')).toBe(false);
  });
});
