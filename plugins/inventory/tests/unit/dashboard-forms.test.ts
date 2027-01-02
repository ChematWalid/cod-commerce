import { MANUAL_STOCK_REASONS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  addBodyOf,
  addErrorsOf,
  addRowsOf,
  appliedToAll,
  NO_FIELDS,
  receivesUnits,
} from '../../dashboard/model/add-form';
import {
  adjustBodyOf,
  answering,
  asksWhoPays,
  directionsOf,
  FIRST_ADJUST_FORM,
  isAnswered,
  mayBeZero,
  recounting,
  shelfAfter,
  withReason,
} from '../../dashboard/model/adjust-form';
import { editableFieldsOf, editBodyOf, editErrorsOf, editFormOf } from '../../dashboard/model/edit-form';
import { typedNumberOf } from '../../dashboard/model/numbers';

const fields = (change: Partial<typeof NO_FIELDS>) => ({ ...NO_FIELDS, ...change });

describe('a number typed in a stock form', () => {
  it.each(['1.000', '1,000', '1 000', '-3', '2.5', 'ten'])('is refused, never guessed: %s', (text) => {
    expect(typedNumberOf(text)).toBeUndefined();
  });

  it('may be typed with Arabic digits, and empty is no number', () => {
    expect([typedNumberOf('١٢٠'), typedNumberOf(' 7 '), typedNumberOf(' ')]).toEqual([120, 7, null]);
  });
});

describe('adding stock', () => {
  it('skips a size left empty, and starts counting one at 0', () => {
    const form = { '1': fields({ quantity: '0' }), '2': NO_FIELDS, '3': fields({ quantity: '5', price: '900' }) };

    expect(addErrorsOf(form)).toEqual({});
    expect(addRowsOf(form)).toEqual([
      { variantId: '1', quantity: 0, price: undefined, lowQuantity: undefined },
      { variantId: '3', quantity: 5, price: 900, lowQuantity: undefined },
    ]);
  });

  it('asks about the wallet once units are typed on any variant, with or without a price', () => {
    const none = { '1': fields({ quantity: '0', price: '900' }), '2': fields({ price: '900' }) };
    const some = { ...none, '3': fields({ quantity: '5' }) };

    expect([receivesUnits({}), receivesUnits(none), receivesUnits(some)]).toEqual([false, false, true]);
    expect(addBodyOf(some, true)).toEqual({ inventories: addRowsOf(some), isAlreadyPaid: false });
    expect(addBodyOf(some, false).isAlreadyPaid).toBe(true);
    expect(addBodyOf(none, false).isAlreadyPaid).toBe(false);
  });

  it('never drops a price or a level typed without a quantity', () => {
    const form = { '1': fields({ price: '900' }), '2': fields({ quantity: '1.000', lowQuantity: 'x' }) };

    expect(addErrorsOf(form)).toEqual({
      '1': { quantity: 'inventory.quantity-missing' },
      '2': { quantity: 'inventory.number-invalid', lowQuantity: 'inventory.number-invalid' },
    });
  });

  it('fills every size with what is typed for all, and leaves the rest of each size alone', () => {
    const form = { '1': fields({ quantity: '4', price: '100' }) };

    expect(appliedToAll(form, ['1', '2'], fields({ price: '900' }))).toEqual({
      '1': fields({ quantity: '4', price: '900' }),
      '2': fields({ price: '900' }),
    });
  });
});

describe('adjusting stock', () => {
  it('sends the change with its sign, and the note only when one is written', () => {
    const form = { ...FIRST_ADJUST_FORM, reason: 'theft_or_loss', direction: 'out', units: '3', note: ' ' } as const;

    expect(adjustBodyOf(form)).toEqual({ reason: 'theft_or_loss', delta: -3, isAlreadyPaid: false });
    expect(adjustBodyOf({ ...form, note: ' lost box ' })).toEqual({
      reason: 'theft_or_loss',
      delta: -3,
      note: 'lost box',
      isAlreadyPaid: false,
    });
  });

  it('asks about the wallet only for goods received at a buy price the member sees', () => {
    const correction = { ...FIRST_ADJUST_FORM, reason: 'correction' } as const;

    expect([900, 0, null, undefined].map((price) => asksWhoPays(FIRST_ADJUST_FORM, price))).toEqual([
      ...[true, false, false, false],
    ]);
    expect(asksWhoPays(correction, 900)).toBe(false);
  });

  it('says goods were already paid for when the wallet is switched off, and forgets it for another reason', () => {
    const form = { ...FIRST_ADJUST_FORM, units: '3' };
    const paid = { ...form, isFromWallet: false };

    expect([adjustBodyOf(form), adjustBodyOf(paid)]).toMatchObject([{ isAlreadyPaid: false }, { isAlreadyPaid: true }]);
    expect(adjustBodyOf(withReason(paid, 'correction'))).toMatchObject({ isAlreadyPaid: false });
  });

  it('offers only what the API takes: goods received are never taken off', () => {
    const both = MANUAL_STOCK_REASONS.filter((reason) => directionsOf(reason).length === 2);

    expect(directionsOf('received')).toEqual(['in']);
    expect(both).toEqual(MANUAL_STOCK_REASONS.filter((reason) => reason !== 'received'));
    expect(MANUAL_STOCK_REASONS.filter(mayBeZero)).toEqual(['correction', 'stock_count']);
  });

  it('turns to adding when the new reason cannot take units off', () => {
    const form = { ...FIRST_ADJUST_FORM, reason: 'damaged', direction: 'out' } as const;

    expect(withReason(form, 'received').direction).toBe('in');
    expect(withReason(form, 'correction').direction).toBe('out');
  });

  it.each(['damaged', 'theft_or_loss', 'promotion_or_gift'] as const)(
    'turns to taking units off when the reason becomes %s, so a loss is never added',
    (reason) => {
      const form = withReason({ ...FIRST_ADJUST_FORM, units: '5' }, reason);

      expect(adjustBodyOf(form)).toMatchObject({ reason, delta: -5 });
    },
  );

  it('shows what the shelf will hold, and nothing for a change that cannot be', () => {
    const form = { ...FIRST_ADJUST_FORM, reason: 'correction', direction: 'out', units: '3' } as const;

    expect([shelfAfter(10, form), shelfAfter(2, form), shelfAfter(undefined, form)]).toEqual([7, null, null]);
    expect(shelfAfter(10, { ...form, units: '' })).toBeNull();
  });
});

describe('counting beside parcels nobody confirmed', () => {
  const box = { units: 2, orderNumber: '1001', packedAt: '2027-01-01T09:00:00.000Z', company: 'Express' };
  const questions = ['7', '8'].map((shipmentId) => ({ ...box, shipmentId }));
  const counting = { ...FIRST_ADJUST_FORM, reason: 'stock_count', units: '2' } as const;
  const answered = answering(answering(counting, '7', true), '8', false);

  it('needs a yes or a no for every box, and chooses none itself', () => {
    const half = answering(counting, '7', false);

    expect([counting, half, answered].map((form) => isAnswered(form, questions))).toEqual([false, false, true]);
    expect(isAnswered(counting, [])).toBe(true);
  });

  it('sends the answers with a count or a correction only', () => {
    const shipments = [
      { shipmentId: '7', isCounted: true },
      { shipmentId: '8', isCounted: false },
    ];

    expect(adjustBodyOf(answered)).toMatchObject({ delta: 2, shipments });
    expect(adjustBodyOf(withReason(answered, 'correction'))).toMatchObject({ shipments });
    expect(adjustBodyOf(withReason(answered, 'received'))?.shipments).toBeUndefined();
    expect(adjustBodyOf(counting)?.shipments).toBeUndefined();
  });

  it('forgets the number and the answers when the count has to be made again, and keeps the note', () => {
    expect(recounting({ ...answered, note: 'Shelf 3' })).toMatchObject({ units: '', answers: {}, note: 'Shelf 3' });
  });
});

describe('editing a buy price and a low-stock level', () => {
  it('offers a price only to a member who may both see and change it', () => {
    expect([...editableFieldsOf(new Set(['inventory.buy-prices.edit']))]).toEqual([]);
    expect([...editableFieldsOf(new Set(['inventory.buy-prices.edit', 'inventory.buy-prices']))]).toEqual(['price']);
    expect([...editableFieldsOf(new Set(['inventory.low-stock.edit']))]).toEqual(['lowQuantity']);
  });

  const item = { price: 900, lowQuantity: 2 };

  it('sends only what changed; an emptied level takes the alert off', () => {
    expect(editBodyOf(editFormOf(item), item)).toBeNull();
    expect(editBodyOf({ price: '950', lowQuantity: '2' }, item)).toEqual({ price: 950 });
    expect(editBodyOf({ price: '900', lowQuantity: '' }, item)).toEqual({ lowQuantity: null });
  });

  it('never sends a price the member may not see', () => {
    const hidden = { lowQuantity: 2 };

    expect(editBodyOf({ ...editFormOf(hidden), lowQuantity: '4' }, hidden)).toEqual({ lowQuantity: 4 });
    expect(editErrorsOf(editFormOf(hidden), hidden)).toEqual({});
  });

  it('says when a price is erased or a number is none', () => {
    expect(editErrorsOf({ price: '', lowQuantity: '1.5' }, item)).toEqual({
      price: 'inventory.price-erased',
      lowQuantity: 'inventory.number-invalid',
    });
    expect(editErrorsOf({ price: '9.5', lowQuantity: '' }, item)).toEqual({ price: 'inventory.price-invalid' });
  });
});
