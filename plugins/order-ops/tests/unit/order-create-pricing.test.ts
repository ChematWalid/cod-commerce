import { lineKeyOf } from '../../dashboard/order-create/model/form';
import { LINE_PROBLEM_REASONS, type LineProblem, type LineProblemReason } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { GENERIC_ERROR_MESSAGE_ID } from '../../dashboard/model/api-error';
import {
  IDLE_PRICING,
  keepingProblems,
  lineProblemTextOf,
  prefillProblemsOf,
  sameProblems,
  pricingOfError,
  pricingOfPreview,
  pricingOfQuote,
  pricingOfStored,
  submitBlockOf,
} from '../../dashboard/order-create/model/pricing';
import { noticeIdsOf, refusalOutcomeOf, TOTAL_CHANGED_MESSAGE_ID } from '../../dashboard/order-create/model/refusal';

const NOT_SOLD: LineProblem = { variantId: '99', reason: 'not-available' };
const plain = (variantId: string) => ({ variantId, contents: null });
const pack = (packedId: string) => ({ variantId: '90', contents: [{ variantId: packedId, quantity: 1 }] });
const quoteWith = (lineProblems: readonly LineProblem[]) => ({
  ...{ total: 8100, shipping: 400, discounts: 0, deliveryPriced: true },
  lineProblems,
});

describe('submit block', () => {
  const ready = pricingOfQuote(
    {
      total: 8100,
      shipping: 400,
      discounts: 0,
      lineProblems: [],
      deliveryPriced: true,
    },
    [],
  );
  const input = { hasStore: true, errors: new Set<never>(), pricing: ready, changed: true };

  it('is open when the form is complete and priced', () => {
    expect(submitBlockOf(input)).toBeNull();
  });

  it('names what to add first, then what to fill in', () => {
    expect(submitBlockOf({ ...input, errors: new Set(['lines', 'name'] as const) })).toBe('order-ops.form-block-lines');
    expect(submitBlockOf({ ...input, errors: new Set(['name'] as const) })).toBe('order-ops.form-block-fields');
  });

  it('waits for the total while the server has not answered', () => {
    expect(submitBlockOf({ ...input, pricing: { ...IDLE_PRICING, status: 'pending' } })).toBe(
      'order-ops.form-block-pricing',
    );
  });

  it('stays closed until an unavailable product is removed (a duplicate)', () => {
    const pricing = pricingOfQuote(quoteWith([NOT_SOLD]), [plain('99')]);

    expect(submitBlockOf({ ...input, pricing })).toBe('order-ops.form-block-unavailable');
  });

  it.each<[LineProblemReason, string]>([
    ['not-available', 'order-ops.form-block-unavailable'],
    ['sold-out', 'order-ops.form-block-unavailable'],
    ['too-few-left', 'order-ops.form-block-unavailable'],
    ['choice-needed', 'order-ops.form-block-pack'],
    ['pack-changed', 'order-ops.form-block-pack'],
    ['too-many-units', 'order-ops.form-block-too-large'],
    ['too-many-products', 'order-ops.form-block-too-large'],
  ])('stays closed for a line that is %s, and marks the line with that reason', (reason, blockId) => {
    const line = pack('31');

    const pricing = pricingOfQuote(quoteWith([{ variantId: '90', reason, line: 0 }]), [line]);

    expect(submitBlockOf({ ...input, pricing })).toBe(blockId);
    expect(pricing.problems.get(lineKeyOf(line))).toEqual([reason]);
  });

  it('has a text of its own for each reason', () => {
    const ids = LINE_PROBLEM_REASONS.map((reason) => lineProblemTextOf(reason).id);

    expect(new Set(ids).size).toBe(LINE_PROBLEM_REASONS.length);
  });

  it('reads a reason it does not know as not available', () => {
    const lineProblems = [{ variantId: '11', reason: 'a-reason-of-tomorrow' }] as unknown as LineProblem[];

    const pricing = pricingOfQuote(quoteWith(lineProblems), [plain('11')]);

    expect(pricing.problems.get(lineKeyOf(plain('11')))).toEqual(['not-available']);
    expect(submitBlockOf({ ...input, pricing })).toBe('order-ops.form-block-unavailable');
  });

  it('marks only the refused one of two packs of one variant, and both when the pack itself is not sold', () => {
    const [red, blue] = [pack('31'), pack('32')];

    const changed = pricingOfQuote(quoteWith([{ variantId: '90', reason: 'pack-changed', line: 1 }]), [red, blue]);
    const unsold = pricingOfQuote(quoteWith([{ variantId: '90', reason: 'not-available' }]), [red, blue]);

    expect([...changed.problems.keys()]).toEqual([lineKeyOf(blue)]);
    expect([...unsold.problems.keys()]).toEqual([lineKeyOf(red), lineKeyOf(blue)]);
  });

  it('stays closed until delivery is priced', () => {
    const pricing = pricingOfQuote(
      {
        total: 8100,
        shipping: 0,
        discounts: 0,
        lineProblems: [],
        deliveryPriced: false,
      },
      [],
    );

    expect(submitBlockOf({ ...input, pricing })).toBe('order-ops.form-block-delivery');
  });

  it('has nothing to save for an edit that changed nothing', () => {
    expect(submitBlockOf({ ...input, changed: false })).toBe('order-ops.form-block-unchanged');
  });

  it('is closed for a server refusal of the cart, naming the products it listed', () => {
    const error = {
      extensions: {
        code: 'order-ops.edit-variant-unavailable',
        lineProblems: [{ variantId: '11', reason: 'not-available' }],
      },
    };
    const pricing = pricingOfError(error, 'order-ops.edit-variant-unavailable', [plain('11')]);

    expect([...pricing.problems.keys()]).toEqual([lineKeyOf(plain('11'))]);
    expect(submitBlockOf({ ...input, pricing })).toBe('order-ops.form-block-unavailable');
  });
});

describe('server pricing views', () => {
  it('reads an edit preview as the money after the edit, its change and its priced lines', () => {
    const totals = { goods: 7000, shipping: 400, discounts: 0, total: 7400 };

    const view = pricingOfPreview({
      before: { ...totals, total: 7900 },
      after: totals,
      delta: -500,
      drift: 0,
      lines: [{ variantId: '11', quantity: 2, unitPrice: 3500, lineTotal: 7000, contents: null }],
    });

    expect(view).toMatchObject({ status: 'ready', total: 7400, delta: -500, hasPriceToday: true });
    expect(view.lineTotals.get(lineKeyOf({ variantId: '11', contents: null }))).toBe(7000);
  });

  it('says when the order has no price of today to compare with, and still what the edit changes', () => {
    const after = { goods: 800, shipping: 500, discounts: 0, total: 1300 };

    const view = pricingOfPreview({ before: null, after, delta: -1500, drift: null, lines: [] });

    expect(view).toMatchObject({ status: 'ready', total: 1300, delta: -1500, hasPriceToday: false });
  });

  it('reads a refusal that says delivery is unavailable as an unpriced delivery', () => {
    const view = pricingOfError(
      { extensions: { code: 'order-ops.delivery-unavailable' } },
      'order-ops.delivery-unavailable',
      [],
    );

    expect(view.deliveryPriced).toBe(false);
  });
});

describe('a refused submit', () => {
  it('asks again when the total changed, and starts again with a new key and a new price', () => {
    expect(refusalOutcomeOf(TOTAL_CHANGED_MESSAGE_ID)).toEqual({ startsAgain: true, asksAgain: true });
  });

  it.each(['order-ops.pack-refused', 'order-ops.too-many-units', 'order-ops.edit-variant-unavailable'])(
    'is priced again after %s, so the refused lines are marked and Save closes',
    (messageId) => {
      expect(refusalOutcomeOf(messageId)).toEqual({ startsAgain: true, asksAgain: false });
    },
  );

  it('keeps the key after a failure with no code, so a retry places one order', () => {
    expect(refusalOutcomeOf(GENERIC_ERROR_MESSAGE_ID)).toEqual({ startsAgain: false, asksAgain: false });
  });
});

describe('the sentences about the last answer and the last save', () => {
  const failed = (errorId: string) => ({ deliveryPriced: true, errorId });

  it('says one refusal once when the new price is refused for the same reason', () => {
    expect(noticeIdsOf(failed('order-ops.pack-refused'), 'order-ops.pack-refused')).toEqual({
      pricing: null,
      refusal: 'order-ops.pack-refused',
    });
  });

  it('says both when they differ, and leaves a changed total to its own notice', () => {
    expect(noticeIdsOf(failed('order-ops.error-generic'), 'order-ops.pack-refused')).toEqual({
      pricing: 'order-ops.error-generic',
      refusal: 'order-ops.pack-refused',
    });
    expect(noticeIdsOf({ deliveryPriced: false, errorId: null }, TOTAL_CHANGED_MESSAGE_ID)).toEqual({
      pricing: 'order-ops.form-delivery-unavailable',
      refusal: null,
    });
  });
});

describe('the problems of the lines while the server is asked again', () => {
  const items = [
    { ...plain('11'), productId: '5', quantity: 1 },
    { ...pack('31'), productId: '9', quantity: 1 },
  ];
  const refused = quoteWith([{ variantId: '90', reason: 'pack-changed', line: 1 }]);
  const pending = { ...IDLE_PRICING, status: 'pending' as const };

  it("starts from the prefill's and keeps the last known ones, without opening Save", () => {
    const known = { problems: prefillProblemsOf({ items, calculated: refused }), lines: items };

    const shown = keepingProblems(pending, known, items);

    expect([...shown.problems]).toEqual([[lineKeyOf(pack('31')), ['pack-changed']]]);
    expect(submitBlockOf({ hasStore: true, errors: new Set(), pricing: shown, changed: true })).toBe(
      'order-ops.form-block-pricing',
    );
  });

  it('drops the reason of a line whose quantity changed, and keeps those of the others', () => {
    const lineProblems: LineProblem[] = [
      { variantId: '11', reason: 'too-few-left', line: 0 },
      { variantId: '90', reason: 'pack-changed', line: 1 },
    ];
    const known = { problems: pricingOfQuote(quoteWith(lineProblems), items).problems, lines: items };
    const recounted = items.map((line) => (line.variantId === '11' ? { ...line, quantity: 2 } : line));

    const shown = keepingProblems(pending, known, recounted);

    expect([...shown.problems.keys()]).toEqual([lineKeyOf(pack('31'))]);
    expect(shown.status).toBe('pending');
  });

  it('gives way to the answer, a price or a refusal', () => {
    const known = { problems: pricingOfQuote(refused, items).problems, lines: items };
    const failed = pricingOfError({}, 'order-ops.error-generic', items);

    expect(keepingProblems(pricingOfQuote(quoteWith([]), items), known, items).problems.size).toBe(0);
    expect(keepingProblems(failed, known, items).problems.size).toBe(0);
  });

  it('tells the same problems from others by what they say', () => {
    const { problems } = pricingOfQuote(refused, items);

    expect(sameProblems(problems, pricingOfQuote(refused, items).problems)).toBe(true);
    expect(sameProblems(problems, new Map())).toBe(false);
  });
});

describe('an edit form before any change', () => {
  it("shows the order's own stored money, with no change from it", () => {
    // Act
    const view = pricingOfStored({
      subtotal: 6400,
      shipping: 600,
      shippingPriceSource: 'quote',
      discountTotal: 640,
      total: 6360,
      itemCount: 2,
    });

    // Assert
    expect(view).toMatchObject({ status: 'ready', total: 6360, shipping: 600, discounts: 640, delta: null });
  });
});
