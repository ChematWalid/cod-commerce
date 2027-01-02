import { type AcceptanceForm, type ContradictedReturn, recordAcceptanceBodySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { canClear, clearedOf, isShut, recordBodyOf } from '../../dashboard/order-detail/model/acceptance';
import { FORM, CORRECTION, WHOLE, RETURNED, READY, drafted, waits, shirts } from './acceptance-form-fixtures';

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

    expect(recordBodyOf(CORRECTION, draft, contradiction)).toMatchObject({
      ...{ seen: '77', reason: 'counted', reverseReturnIds: ['5', '6'] },
    });
  });
});

describe('recording again after an undo', () => {
  it('is a first record once more: what the reloaded form was seen as, and no reason asked or sent', () => {
    const update = { kept: shirts(2), cash: '2500' };
    const reloaded: AcceptanceForm = { ...FORM, version: '78' };
    const again = recordBodyOf(reloaded, drafted(reloaded, update), null);

    expect(again).toEqual({ ...recordBodyOf(FORM, drafted(FORM, update), null), seen: '78' });
    expect(again).not.toHaveProperty('reason');
    expect(waits(reloaded, update, READY)).toBeNull();
  });
});

describe('a form that is blocked', () => {
  it('still sends that everything was kept and paid when only that may be recorded (issue 878)', () => {
    const collected: AcceptanceForm = { ...FORM, blocked: 'collected', onlyEverything: true };
    const body = recordBodyOf(collected, clearedOf(collected, drafted(collected, {})), null);

    expect([FORM, collected, { ...collected, onlyEverything: false }].map(isShut)).toEqual([false, false, true]);
    expect(body).toMatchObject({ seen: null, cash: 3_500 });
    expect(body.kept.map(({ quantity }) => quantity)).toEqual([3, 1, 1]);
  });
});

describe('the answer that clears', () => {
  it('is offered where it would change what stands', () => {
    const answered = { ...RETURNED, acceptanceId: '79', cash: 0 };

    const forms = [FORM, CORRECTION, WHOLE, RETURNED, { ...answered, cash: 500 }, answered];

    expect(forms.map(canClear)).toEqual([true, true, false, true, true, false]);
  });

  const everything = [3, 1, 1];
  it.each<[string, AcceptanceForm, readonly number[], object]>([
    ['everything was kept and paid', FORM, everything, { seen: null, cash: 3_500 }],
    ['everything after all, with the reason', CORRECTION, everything, { seen: '77', cash: 3_500, reason: 'counted' }],
    ['nothing was paid on a returned parcel', RETURNED, [], { seen: null, cash: 0 }],
    [
      'nothing after all',
      { ...RETURNED, acceptanceId: '78', version: '78', cash: 500 },
      [],
      { cash: 0, reason: 'counted' },
    ],
  ])('says that %s, whatever was typed before', (_case, form, quantities, sent) => {
    const typedBefore = drafted(form, { kept: shirts(2), cash: '700', reason: 'counted' });

    const body = recordBodyOf(form, clearedOf(form, typedBefore), null);

    expect(body).toMatchObject(sent);
    expect(body.kept.map(({ quantity }) => quantity)).toEqual(quantities);
    expect('reason' in body).toBe('reason' in sent);
    expect(recordAcceptanceBodySchema.safeParse(body).success).toBe(true);
  });

  it('types no cash for an exchange', () => {
    const exchange = { ...FORM, isExchange: true };

    expect(recordBodyOf(exchange, clearedOf(exchange, drafted(exchange, {})), null)).not.toHaveProperty('cash');
  });
});
