import { describe, expect, it } from 'vitest';
import type { OfferOptionDto, OrderDetailDto } from '../../dashboard/order-detail/dto';
import {
  canSwitchOf,
  changedStepOf,
  confirmStepOf,
  signedAmountOf,
  switchInputOf,
  unavailableMessageIdOf,
} from '../../dashboard/order-detail/model/upsell';

const OPTION: OfferOptionDto = {
  kind: 'tier',
  quantity: 3,
  total: 8_820,
  delta: 3_120,
  closest: true,
  freeDelivery: false,
};

const ORDER = {
  id: '10',
  items: [
    { variantId: '7', productId: '77', name: 'Kaftan', sku: 'K-1', quantity: 1, kind: 'cart' },
    { variantId: '9', productId: '99', name: 'Gift', sku: null, quantity: 1, kind: 'gift' },
  ],
  buyer: {
    name: 'Amina',
    phone: '+213551234567',
    wilayaCode: '16',
    communeOns: '1601',
    address: 'Rue 1',
    deliveryType: 'home',
    note: null,
  },
  allowedActions: ['confirm', 'edit'],
} as unknown as OrderDetailDto;

const totalChanged = (preview: unknown) => ({ extensions: { code: 'order-ops.order-total-changed', preview } });

describe('order page upsell: the Switch flow', () => {
  it("starts from the option's own priced total and its delta, before anything is written", () => {
    expect(confirmStepOf(OPTION)).toEqual({ phase: 'confirm', quantity: 3, total: 8_820, delta: 3_120 });
  });

  it('takes the fresh total and delta from a changed-total refusal, to confirm again', () => {
    const step = confirmStepOf(OPTION);
    const error = totalChanged({ after: { total: 8_900 }, delta: 3_200 });

    expect(changedStepOf(step, error)).toEqual({ phase: 'changed', quantity: 3, total: 8_900, delta: 3_200 });
  });

  it('gives no fresh step for another refusal or a refusal without a preview', () => {
    const step = confirmStepOf(OPTION);

    expect(changedStepOf(step, { extensions: { code: 'order-ops.order-not-editable' } })).toBeNull();
    expect(changedStepOf(step, totalChanged(undefined))).toBeNull();
    expect(changedStepOf(step, new Error('network'))).toBeNull();
  });

  it("sends the option's quantity on the order's plain line, the order's own buyer and the total seen", () => {
    const input = switchInputOf(ORDER, confirmStepOf(OPTION));

    expect(input).toEqual({
      lines: [{ variantId: '7', quantity: 3 }],
      client: {
        name: 'Amina',
        phone: '+213551234567',
        wilayaCode: '16',
        communeOns: '1601',
        address: 'Rue 1',
        deliveryType: 'home',
        note: null,
      },
      expectedTotal: 8_820,
    });
  });

  it('re-confirms at the fresh total, not the stale one', () => {
    const fresh = changedStepOf(confirmStepOf(OPTION), totalChanged({ after: { total: 8_900 }, delta: 3_200 }));

    expect(fresh === null ? null : switchInputOf(ORDER, fresh)).toMatchObject({ expectedTotal: 8_900 });
  });

  it('offers the Switch only when the server lists edit and the phone is not hidden', () => {
    const masked = { ...ORDER, buyer: { ...ORDER.buyer, phone: null } };

    expect([canSwitchOf(ORDER), canSwitchOf({ ...ORDER, allowedActions: ['confirm'] }), canSwitchOf(masked)]).toEqual([
      true,
      false,
      false,
    ]);
    expect(switchInputOf(masked, confirmStepOf(OPTION))).toBeNull();
  });
});

describe('order page upsell: wording', () => {
  it('signs a delta so more reads +, less reads the minus sign, equal reads bare', () => {
    expect(signedAmountOf(3_120, 'en')).toMatch(/^\+/);
    expect(signedAmountOf(-500, 'en')).toMatch(/^−500/);
    expect(signedAmountOf(0, 'en')).not.toMatch(/^[+−]/);
  });

  it('says why there is no offer in one sentence per reason, with a general one for an unknown reason', () => {
    expect(unavailableMessageIdOf('multi-line')).toBe('order-ops.upsell-unavailable-multi-line');
    expect(unavailableMessageIdOf('not-editable')).toBe('order-ops.upsell-unavailable-not-editable');
    expect(unavailableMessageIdOf('something-new')).toBe('order-ops.upsell-unavailable-other');
  });
});
