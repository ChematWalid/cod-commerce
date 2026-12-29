import { describe, expect, it } from 'vitest';
import type { PickerProductDto, PickerVariantDto, PrefillDto } from '../../dashboard/order-create/dto';
import {
  EMPTY_FORM,
  fieldErrorsOf,
  formOfOrder,
  formOfPrefill,
  lineKeyOf,
  type LineDraft,
  lineOfVariant,
  mergedLines,
  type OrderForm,
} from '../../dashboard/order-create/model/form';
import { pricingOfPreview } from '../../dashboard/order-create/model/pricing';
import { differs, duplicateBodyOf, editBodyOf, placementOf } from '../../dashboard/order-create/model/requests';
import { ORDER } from './order-create-fixtures';

const LINE: LineDraft = {
  variantId: '11',
  productId: '5',
  name: 'Shoe',
  sku: 'SH-1',
  listPrice: 3500,
  quantity: 2,
  contents: null,
  packedNames: {},
  isPack: false,
};
const MONEY = { goods: 7200, shipping: 0, discounts: 0, total: 7200 };
const VALID: OrderForm = {
  ...EMPTY_FORM,
  name: 'Amina Benali',
  phone: '0551234567',
  wilayaCode: '16',
  communeOns: '1601',
  lines: [LINE],
};

describe('order form validation', () => {
  it('marks every required field of an empty form', () => {
    const errors = fieldErrorsOf(EMPTY_FORM);

    expect([...errors].sort()).toEqual(['commune', 'lines', 'name', 'phone', 'wilaya']);
  });

  it('accepts a complete form', () => {
    expect(fieldErrorsOf(VALID).size).toBe(0);
  });

  it('marks a phone the shared schema refuses, and only the phone', () => {
    const errors = fieldErrorsOf({ ...VALID, phone: '12345' });

    expect([...errors]).toEqual(['phone']);
  });

  it('marks a typed delivery price that is not a whole number of dinars', () => {
    const errors = fieldErrorsOf({ ...VALID, shippingOverride: '12.5' });

    expect([...errors]).toEqual(['shipping']);
  });
});

describe('order form requests', () => {
  it('sends the cart as variant and quantity only, never a price', () => {
    const body = placementOf('3', VALID);

    expect(body.orderItems).toEqual([{ variantId: '11', quantity: 2 }]);
    expect(JSON.stringify(body)).not.toMatch(/price|total/i);
  });

  it('sends what is in a pack back as it was given, one line for each content', () => {
    const [red, blue] = ['31', '32'].map((variantId) => ({
      ...LINE,
      variantId: '90',
      quantity: 1,
      contents: [{ variantId, quantity: 1 }],
    }));
    if (red === undefined || blue === undefined) throw new Error('no lines');

    const form = { ...VALID, lines: mergedLines([red, blue, red]) };

    expect(placementOf('3', form).orderItems).toEqual([
      { variantId: '90', quantity: 2, contents: red.contents },
      { variantId: '90', quantity: 1, contents: blue.contents },
    ]);
  });

  it('shows each content of a pack at its own total', () => {
    const contents = [{ variantId: '31', quantity: 1 }];
    const line = { variantId: '90', unitPrice: 2400 };
    const preview = {
      ...{ before: MONEY, after: MONEY, delta: 0, drift: 0 },
      lines: [
        { ...line, quantity: 1, lineTotal: 2400, contents },
        { ...line, quantity: 2, lineTotal: 4800, contents: null },
      ],
    };

    const { lineTotals } = pricingOfPreview(preview);

    expect(lineTotals.get(lineKeyOf({ variantId: '90', contents }))).toBe(2400);
    expect(lineTotals.get(lineKeyOf({ variantId: '90', contents: null }))).toBe(4800);
  });

  it('places a duplicate with no total of its own', () => {
    const body = duplicateBodyOf(VALID);

    expect(Object.keys(body).sort()).toEqual(['orderClient', 'orderItems']);
  });

  it('sends a typed delivery price only for a caller the server allowed, and names it manual', () => {
    const typed = { ...VALID, shippingOverride: '600' };

    const allowed = editBodyOf(typed, 7900, { mayTypeShipping: true, mayEditDetails: true, mayEditItems: true });
    const refused = editBodyOf(typed, 7900, { mayTypeShipping: false, mayEditDetails: true, mayEditItems: true });

    expect(allowed).toMatchObject({ shippingPrice: 600, shippingPriceSource: 'manual', expectedTotal: 7900 });
    expect(refused).not.toHaveProperty('shippingPrice');
  });

  it('sends no buyer for a member who may only change the products, so none of it can count as a change', () => {
    const body = editBodyOf(VALID, 7900, { mayTypeShipping: false, mayEditDetails: false, mayEditItems: true });

    expect(body).toEqual({ lines: [{ variantId: '11', quantity: 2 }], expectedTotal: 7900 });
  });

  it('sends no lines for a member who may only change the details, so an old form cannot ask for old products', () => {
    const body = editBodyOf(VALID, 7900, { mayTypeShipping: false, mayEditDetails: true, mayEditItems: false });

    expect(Object.keys(body).sort()).toEqual(['client', 'expectedTotal']);
  });

  it('sends an empty address and note as null', () => {
    expect(placementOf('3', VALID).orderClient).toMatchObject({ address: null, note: null });
  });

  it('tells a changed form from an untouched one', () => {
    expect(differs(VALID, VALID)).toBe(false);
    expect(differs(VALID, { ...VALID, note: 'call first' })).toBe(true);
    expect(differs(VALID, { ...VALID, lines: [{ ...LINE, name: 'Shoe, renamed' }] })).toBe(false);
  });
});

describe('order form prefill', () => {
  it('merges lines of one variant and caps the quantity', () => {
    const merged = mergedLines([LINE, { ...LINE, quantity: 999 }]);

    expect(merged).toHaveLength(1);
    expect(merged[0]?.quantity).toBe(999);
  });

  it('builds the edit form from cart and gift lines and leaves add-on lines to the order', () => {
    const form = formOfOrder(ORDER);

    expect(form.lines.map((line) => [line.variantId, line.quantity])).toEqual([['11', 3]]);
    expect(form.phone).toBe('+213551234567');
  });

  it('names a duplicate prefill line from the source order and keeps unknown ones nameless', () => {
    const prefill: PrefillDto = {
      client: { ...ORDER.buyer, phone: '+213551234567' },
      items: [
        { variantId: '11', productId: '5', quantity: 2, contents: [{ variantId: '31', quantity: 1 }] },
        { variantId: '99', productId: null, quantity: 1, contents: null },
      ],
      original: { total: 7900 },
      calculated: { total: 8100, shipping: 400, discounts: 0, lineProblems: [], deliveryPriced: true },
      copiedFrom: '1001',
    };

    const form = formOfPrefill(prefill, ORDER);

    expect(form.lines.map((line) => line.name)).toEqual(['Shoe', null]);
    expect(form.lines.map((line) => line.contents)).toEqual([[{ variantId: '31', quantity: 1 }], null]);
  });
});

describe('the line a picked variant adds', () => {
  const product: PickerProductDto = {
    id: '5',
    title: 'Linen shirt',
    type: 'physical',
    status: 'ENABLED',
    variants: [],
  };
  const lineOf = (name: string): string =>
    lineOfVariant(product, { id: '11', name, sku: '', price: 100, isHidden: false } satisfies PickerVariantDto).name ??
    '';

  it('shows the variant name once when it already starts with the product title', () => {
    expect(lineOf('Linen shirt - small')).toBe('Linen shirt - small');
  });

  it('shows a name that follows the title with a space once', () => {
    expect(lineOf('Linen shirt small')).toBe('Linen shirt small');
  });

  it('does not take a name that only begins with the same letters for one that carries the title', () => {
    expect(lineOf('Linen shirtwaist')).toBe('Linen shirt · Linen shirtwaist');
  });

  it('prefixes the title when the variant name does not carry it', () => {
    expect(lineOf('small')).toBe('Linen shirt · small');
  });

  it('shows just the title for an empty or identical variant name', () => {
    expect(lineOf('')).toBe('Linen shirt');
    expect(lineOf('Linen shirt')).toBe('Linen shirt');
  });
});
