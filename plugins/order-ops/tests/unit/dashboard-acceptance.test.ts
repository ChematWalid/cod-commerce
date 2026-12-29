import {
  ACCEPTANCE_BLOCKS,
  ACCEPTANCE_ERROR_CODES,
  acceptanceBlockCodeOf,
  type AcceptanceForm,
  clearAcceptanceBodySchema,
  type ContradictedReturn,
  recordAcceptanceBodySchema,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { errorMessageIdOf } from '../../dashboard/model/api-error';
import { ACCEPTANCE_BLOCK_MESSAGE_IDS } from '../../dashboard/model/return-messages';
import {
  canQuote,
  contradictionIn,
  draftOf,
  isChangedMeanwhile,
  keptGroupsOf,
  mayRecordAcceptance,
  NOTHING_TYPED,
  type QuoteView,
  quoteViewOf,
  recordBodyOf,
  refusedCountOf,
  seenOf,
  type TypedAcceptance,
  typedOver,
  undoBodyOf,
  undoneLinesOf,
  waitIdOf,
} from '../../dashboard/order-detail/model/acceptance';

const SHIRT = { itemId: '10', componentId: null, label: 'Shirt', packLabel: null, ordered: 3, kept: 3 };
const PACK = { itemId: '20', packLabel: 'Duo', ordered: 1, kept: 1 };
const CAP = { ...PACK, componentId: '21', label: 'Cap' };
const BELT = { ...PACK, componentId: '22', label: 'Belt' };
const FORM: AcceptanceForm = {
  ...{ blocked: null, asks: 'kept-units', acceptanceId: null, isExchange: false },
  ...{ cash: null, total: 3_500, shipping: 500, units: [SHIRT, CAP, BELT] },
};
const CORRECTION: AcceptanceForm = {
  ...{ ...FORM, acceptanceId: '77', cash: 2_500 },
  units: [{ ...SHIRT, kept: 2 }, CAP, BELT],
};
const RETURNED: AcceptanceForm = { ...FORM, asks: 'cash-only', units: [] };
const IDLE: QuoteView = { status: 'idle' };
const QUOTE = { expected: 2_500, collect: 2_500, owed: 0 };
const READY: QuoteView = { status: 'ready', quote: QUOTE };

const typed = (form: AcceptanceForm, update: Partial<TypedAcceptance>) => {
  const { cash, ...rest } = update;
  return typedOver(form, NOTHING_TYPED, { ...rest, ...(typeof cash === 'string' ? { cash } : {}) });
};
const drafted = (form: AcceptanceForm, update: Partial<TypedAcceptance>) => draftOf(form, typed(form, update));
const waits = (form: AcceptanceForm, update: Partial<TypedAcceptance>, quote: QuoteView = IDLE) =>
  waitIdOf(form, drafted(form, update), quote)?.replace('order-ops.acceptance-wait-', '') ?? null;
const shirts = (quantity: number) => ({ '10': quantity });

describe('what was typed over the form', () => {
  it("starts at the server's numbers", () => {
    expect(refusedCountOf(FORM, draftOf(FORM, NOTHING_TYPED))).toBe(0);
    expect(draftOf(CORRECTION, NOTHING_TYPED)).toMatchObject({ cash: '2500', reason: '' });
    expect(refusedCountOf(CORRECTION, draftOf(CORRECTION, NOTHING_TYPED))).toBe(1);
  });

  it('is kept where it still fits once the form is read again', () => {
    const own = typed(FORM, { kept: shirts(2), cash: '900', reason: 'counted' });
    const smaller = { ...CORRECTION, units: [{ ...SHIRT, ordered: 1, kept: 1 }, CAP] };

    expect(refusedCountOf(CORRECTION, draftOf(CORRECTION, own))).toBe(1);
    expect(draftOf(smaller, own)).toMatchObject({ cash: '900', reason: 'counted' });
    expect(refusedCountOf(smaller, draftOf(smaller, own))).toBe(0);
  });

  it('is dropped, but for the reason, when the form asks something else', () => {
    const own = typed(FORM, { kept: shirts(2), cash: '900', reason: 'counted' });

    expect(draftOf(RETURNED, own)).toEqual({ kept: {}, cash: '', reason: 'counted' });
  });
});

describe('why saving waits', () => {
  it.each<[string, readonly [AcceptanceForm, Partial<TypedAcceptance>, QuoteView], string | null]>([
    ['everything kept', [FORM, { cash: '3500' }, IDLE], 'refused'],
    ['everything kept on a correction', [CORRECTION, { kept: shirts(3) }, IDLE], 'undo'],
    ['no cash', [FORM, { kept: shirts(2) }, READY], 'cash'],
    ['cash that is no whole number', [FORM, { kept: shirts(2), cash: '12.5' }, READY], 'cash'],
    ['cash of 0', [FORM, { kept: shirts(2), cash: '0' }, READY], null],
    ['Arabic digits', [FORM, { kept: shirts(2), cash: '٢٥٠٠' }, READY], null],
    ['amounts that failed to load', [FORM, { kept: shirts(2), cash: '2500' }, { status: 'failed' }], null],
    ['a correction without its reason', [CORRECTION, { reason: '  ' }, READY], 'reason'],
    ['a correction', [CORRECTION, { reason: 'counted' }, READY], null],
    ['nothing paid on a returned parcel', [RETURNED, { cash: '0' }, IDLE], 'paid'],
    ['nothing paid any more', [{ ...RETURNED, acceptanceId: '78', cash: 500 }, { cash: '0' }, IDLE], 'unpaid'],
    ['the delivery paid on a returned parcel', [RETURNED, { cash: '500' }, IDLE], null],
    ['an exchange without its amounts', [{ ...FORM, isExchange: true }, { kept: shirts(2) }, IDLE], 'amounts'],
    ['an exchange', [{ ...FORM, isExchange: true }, { kept: shirts(2) }, READY], null],
  ])('%s', (_case, asked, waitsFor) => {
    expect(waits(...asked)).toBe(waitsFor);
  });

  it('says to return the parcel when nothing was kept', () => {
    const none = Object.fromEntries(Object.keys(draftOf(FORM, NOTHING_TYPED).kept).map((id) => [id, 0]));

    expect(waits(FORM, { kept: none })).toBe('nothing');
    expect(canQuote(FORM, drafted(FORM, { kept: none }))).toBe(false);
  });
});

describe('the amounts of the server', () => {
  const two = [{ itemId: '10', componentId: null, quantity: 2 }];
  const one = [{ itemId: '10', componentId: null, quantity: 1 }];
  const answer = { isWanted: true, asked: two, shown: two, isError: false, data: QUOTE };

  it('are asked only while a part is kept and nothing blocks', () => {
    expect(canQuote(FORM, drafted(FORM, { kept: shirts(2) }))).toBe(true);
    expect(canQuote(FORM, drafted(FORM, {}))).toBe(false);
    expect(canQuote({ ...FORM, blocked: 'in-progress' }, drafted(FORM, { kept: shirts(2) }))).toBe(false);
    expect(canQuote(RETURNED, drafted(RETURNED, {}))).toBe(false);
  });

  it('are shown only for the numbers now on screen', () => {
    expect(quoteViewOf(answer)).toEqual(READY);
    expect(quoteViewOf({ ...answer, asked: one })).toEqual({ status: 'waiting' });
    expect(quoteViewOf({ ...answer, isWanted: false })).toEqual(IDLE);
    expect(quoteViewOf({ ...answer, data: undefined, isError: true })).toEqual({ status: 'failed' });
  });
});

describe('the bodies', () => {
  const contradiction = { returns: [{ id: '5' }, { id: '6' }] as unknown as ContradictedReturn[], mayReverse: true };

  it('name every unit, the cash and what was seen', () => {
    const body = recordBodyOf(FORM, drafted(FORM, { kept: shirts(2), cash: '2500' }), null);

    expect(body).toEqual({
      kept: [
        { itemId: '10', componentId: null, quantity: 2 },
        { itemId: '20', componentId: '21', quantity: 1 },
        { itemId: '20', componentId: '22', quantity: 1 },
      ],
      ...{ cash: 2_500, seen: null },
    });
    expect(recordAcceptanceBodySchema.safeParse(body).success).toBe(true);
  });

  it('leave the cash out on an exchange, and the units out on a returned parcel', () => {
    const exchange = { ...FORM, isExchange: true };

    expect(recordBodyOf(exchange, drafted(exchange, { kept: shirts(2) }), null)).not.toHaveProperty('cash');
    expect(recordBodyOf(RETURNED, drafted(RETURNED, { cash: '500' }), null)).toEqual({
      ...{ kept: [], seen: null, cash: 500 },
    });
  });

  it('give the reason of a correction and the returns it undoes', () => {
    const draft = drafted(CORRECTION, { reason: ' counted ' });
    const record = recordBodyOf(CORRECTION, draft, contradiction);
    const undo = undoBodyOf(CORRECTION, draft, contradiction);

    expect(record).toMatchObject({ seen: '77', reason: 'counted', reverseReturnIds: ['5', '6'] });
    expect(undo).toEqual({ seen: '77', reason: 'counted', reverseReturnIds: ['5', '6'] });
    expect(clearAcceptanceBodySchema.safeParse(undo).success).toBe(true);
    expect(undoBodyOf(FORM, draft, null)).toBeNull();
  });
});

describe('recording again after an undo', () => {
  it('is a first record once more: what the reloaded form was seen as, and no reason asked or sent', () => {
    const update = { kept: shirts(2), cash: '2500' };
    const first = recordBodyOf(FORM, drafted(FORM, update), null);
    const undo = undoBodyOf(CORRECTION, drafted(CORRECTION, { reason: 'counted' }), null);
    const reloaded: AcceptanceForm = { ...CORRECTION, acceptanceId: null, cash: null, units: FORM.units };
    const again = recordBodyOf(reloaded, drafted(reloaded, update), null);

    expect(first.seen).toBe(seenOf(FORM));
    expect(undo?.seen).toBe(seenOf(CORRECTION));
    expect(again).toEqual({ ...first, seen: seenOf(reloaded) });
    expect(again).not.toHaveProperty('reason');
    expect(waits(reloaded, update, READY)).toBeNull();
    expect(undoBodyOf(reloaded, drafted(reloaded, { reason: 'counted' }), null)).toBeNull();
  });
});

describe('refusals', () => {
  it('says each block and each code in its own sentence', () => {
    const codes = [...Object.values(ACCEPTANCE_ERROR_CODES), ...ACCEPTANCE_BLOCKS.map(acceptanceBlockCodeOf)];
    const ids = codes.map((code) => errorMessageIdOf({ status: 409, code }));

    expect(new Set(ids).size).toBe(codes.length);
    expect(ids).not.toContain('order-ops.error-generic');
    expect(new Set(Object.values(ACCEPTANCE_BLOCK_MESSAGE_IDS)).size).toBe(ACCEPTANCE_BLOCKS.length);
  });

  it('says who may, also on a 403', () => {
    expect(errorMessageIdOf({ status: 403, code: ACCEPTANCE_ERROR_CODES.FORBIDDEN })).toBe(
      'order-ops.acceptance-not-allowed',
    );
    expect(errorMessageIdOf({ status: 403 })).toBe('order-ops.error-forbidden');
  });

  it('reads the returns that contradict, and lists what undoing them moves', () => {
    const undone = {
      ...{ id: '5', kind: 'refused', restock: 1, damaged: 0, missing: 0 },
      moves: [{ name: 'Shirt', move: 'off-shelf', quantity: 1 }],
      countedSince: [{ name: 'Cap', bucket: 'damaged' }],
    } as unknown as ContradictedReturn;
    const error = { code: ACCEPTANCE_ERROR_CODES.CONTRADICTED, body: { returns: [undone], mayReverse: true } };

    expect(contradictionIn(error)).toEqual({ returns: [undone], mayReverse: true });
    expect(contradictionIn({ code: ACCEPTANCE_ERROR_CODES.CHANGED })).toBeNull();
    expect(isChangedMeanwhile({ code: ACCEPTANCE_ERROR_CODES.CHANGED })).toBe(true);
    expect(undoneLinesOf(undone)).toEqual([
      { messageId: 'order-ops.undo-off-shelf', name: 'Shirt', count: 1 },
      { messageId: 'order-ops.undo-damaged-stays', name: 'Cap' },
    ]);
  });
});

describe('the dialog', () => {
  it("puts a pack's products under its name", () => {
    expect(keptGroupsOf(FORM.units)).toEqual([
      { itemId: '10', isPack: false, packLabel: null, units: [SHIRT] },
      { itemId: '20', isPack: true, packLabel: 'Duo', units: [CAP, BELT] },
    ]);
  });

  it('is for who may record or correct', () => {
    expect(mayRecordAcceptance({ allowedActions: ['record_acceptance'] })).toBe(true);
    expect(mayRecordAcceptance({ allowedActions: ['correct_acceptance'] })).toBe(true);
    expect(mayRecordAcceptance({ allowedActions: ['exchange'] })).toBe(false);
  });
});
