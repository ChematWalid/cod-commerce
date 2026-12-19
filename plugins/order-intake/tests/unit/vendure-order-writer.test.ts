import type { CustomerService, Order, OrderService, ShippingMethodService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { STOCK_REFUSAL_STEP } from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';
import type { OrderBuildRequest } from '../../domain/order-build';
import { VendureOrderWriter } from '../../infrastructure/vendure-order-writer';
import type { SaleableStockCheck } from '../../infrastructure/vendure/saleable-stock';
import { A_CONTEXT } from '../support/recording-ports';

const REQUEST: OrderBuildRequest = {
  customerId: '11',
  recipient: { name: 'Test Buyer', phoneE164: '+213555000001', provinceCode: '16', townOns: '1601' },
  lines: [{ variantId: '31', quantity: 2, unitPrice: 1500 }],
  shipping: 400,
  discounts: [],
  total: 3400,
  channel: 'storefront',
};

/** A Vendure error result as the order services answer it. */
const errorResult = (typename: string) => ({ __typename: typename, errorCode: typename, message: typename });

/** How the fake Vendure answers the two steps these tests refuse. */
interface VendureAnswers {
  readonly addItemsError?: string;
  readonly arrangingError?: string;
}

const AN_ORDER = { id: '21', totalWithTax: REQUEST.total, lines: [] } as unknown as Order;

function fakeOrders(answers: VendureAnswers): OrderService {
  const fake = {
    create: () => Promise.resolve(AN_ORDER),
    addItemsToOrder: () =>
      Promise.resolve({
        errorResults: answers.addItemsError === undefined ? [] : [errorResult(answers.addItemsError)],
      }),
    updateCustomFields: () => Promise.resolve(AN_ORDER),
    addCustomerToOrder: () => Promise.resolve(AN_ORDER),
    setShippingAddress: () => Promise.resolve(AN_ORDER),
    setShippingMethod: () => Promise.resolve(AN_ORDER),
    transitionToState: () =>
      Promise.resolve(answers.arrangingError === undefined ? AN_ORDER : errorResult(answers.arrangingError)),
    findOne: () => Promise.resolve(AN_ORDER),
  };
  return fake as unknown as OrderService;
}

const CUSTOMERS = { findOne: () => Promise.resolve({ id: '11' }) } as unknown as CustomerService;
const SHIPPING = { findAll: () => Promise.resolve({ items: [{ id: '41' }] }) } as unknown as ShippingMethodService;

/** A stock check that finds the units short when `short`, else enough. */
function stockCheck(short: boolean): SaleableStockCheck {
  const check = {
    assertStillSaleable: () =>
      short ? Promise.reject(new OrderBuildRefusedError(STOCK_REFUSAL_STEP, 'short')) : Promise.resolve(),
  };
  return check as unknown as SaleableStockCheck;
}

function writerWith(answers: VendureAnswers, short = false): VendureOrderWriter {
  return new VendureOrderWriter(fakeOrders(answers), CUSTOMERS, SHIPPING, stockCheck(short));
}

/** The step `buildOrder` was refused at. */
async function refusedStep(writer: VendureOrderWriter): Promise<string> {
  const error: unknown = await writer.buildOrder(A_CONTEXT, REQUEST).then(
    () => null,
    (caught: unknown) => caught,
  );
  if (!(error instanceof OrderBuildRefusedError)) throw new Error('buildOrder was not refused');
  return error.step;
}

describe('the Vendure order writer refusals (D3434)', () => {
  it('refuses a line Vendure finds short of stock at the stock step', async () => {
    // Arrange
    const writer = writerWith({ addItemsError: 'InsufficientStockError' });

    // Act
    const step = await refusedStep(writer);

    // Assert
    expect(step).toBe(STOCK_REFUSAL_STEP);
  });

  it('keeps any other line refusal at the addItems step', async () => {
    // Arrange
    const writer = writerWith({ addItemsError: 'OrderLimitError' });

    // Act
    const step = await refusedStep(writer);

    // Assert
    expect(step).toBe('addItems');
  });

  it('refuses at the stock step when ArrangingPayment is refused and the stock ran short', async () => {
    // Arrange
    const writer = writerWith({ arrangingError: 'OrderStateTransitionError' }, true);

    // Act
    const step = await refusedStep(writer);

    // Assert
    expect(step).toBe(STOCK_REFUSAL_STEP);
  });

  it('keeps an ArrangingPayment refusal with enough stock at its own step', async () => {
    // Arrange
    const writer = writerWith({ arrangingError: 'OrderStateTransitionError' }, false);

    // Act
    const step = await refusedStep(writer);

    // Assert
    expect(step).toBe('ArrangingPayment');
  });
});

/** What the writer handed Vendure: the line inputs and every order custom-field update. */
interface Handed {
  readonly items: unknown[];
  readonly customFields: unknown[];
}

/** A writer over a Vendure that accepts every step, records what it was handed and arranges `arranged`. */
function recordingWriter(handed: Handed, arranged: Order = AN_ORDER): VendureOrderWriter {
  const orders = {
    ...(fakeOrders({}) as unknown as Record<string, unknown>),
    transitionToState: () => Promise.resolve(arranged),
    findOne: () => Promise.resolve(arranged),
    addItemsToOrder: (_ctx: unknown, _id: unknown, items: unknown[]) => {
      handed.items.push(...items);
      return Promise.resolve({ errorResults: [] });
    },
    updateCustomFields: (_ctx: unknown, _id: unknown, fields: unknown) => {
      handed.customFields.push(fields);
      return Promise.resolve(AN_ORDER);
    },
  };
  return new VendureOrderWriter(orders as unknown as OrderService, CUSTOMERS, SHIPPING, stockCheck(false));
}

describe('what the Vendure order keeps of the intake (#352, #353)', () => {
  it('marks a gift line with its offer and an add-on line with its offer and parent, leaving a cart line unmarked', async () => {
    // Arrange
    const handed: Handed = { items: [], customFields: [] };
    const gift = { variantId: '31', quantity: 1, unitPrice: 1500, giftOfferId: '62' };
    const addon = { variantId: '32', quantity: 1, unitPrice: 0, addon: { offerId: '63', parentVariantId: '31' } };
    const request = { ...REQUEST, lines: [...REQUEST.lines, gift, addon], total: 4900 };
    const arranged = { id: '21', totalWithTax: 4900, lines: [] } as unknown as Order;

    // Act
    await recordingWriter(handed, arranged).buildOrder(A_CONTEXT, request);

    // Assert
    const unmarked = { giftOfferId: null, addonOfferId: null, addonParentVariantId: null };
    expect(handed.items).toEqual([
      { productVariantId: '31', quantity: 2, customFields: { quotedUnitPrice: 1500, ...unmarked } },
      { productVariantId: '31', quantity: 1, customFields: { quotedUnitPrice: 1500, ...unmarked, giftOfferId: '62' } },
      {
        productVariantId: '32',
        quantity: 1,
        customFields: { quotedUnitPrice: 0, ...unmarked, addonOfferId: '63', addonParentVariantId: '31' },
      },
    ]);
  });

  it('answers the product of each ordered variant and every translated name of those products', async () => {
    // Arrange
    const variant = (id: string, productId: string, names: readonly string[]) => ({
      productVariant: { id, productId, product: { translations: names.map((name) => ({ name })) } },
    });
    const lines = [variant('31', '71', ['Caftan', 'قفطان']), variant('32', '72', ['Robe'])];
    const arranged = { id: '21', totalWithTax: REQUEST.total, lines } as unknown as Order;

    // Act
    const built = await recordingWriter({ items: [], customFields: [] }, arranged).buildOrder(A_CONTEXT, REQUEST);

    // Assert
    expect(built.productIds).toEqual({ '31': '71', '32': '72' });
    expect(built.productNames).toEqual(['Caftan', 'قفطان', 'Robe']);
  });

  it('stores the buyer note on the order, and null when there is none', async () => {
    // Arrange
    const withNote: Handed = { items: [], customFields: [] };
    const withoutNote: Handed = { items: [], customFields: [] };

    // Act
    await recordingWriter(withNote).buildOrder(A_CONTEXT, { ...REQUEST, note: 'Call before 5 pm' });
    await recordingWriter(withoutNote).buildOrder(A_CONTEXT, REQUEST);

    // Assert
    expect(withNote.customFields[0]).toMatchObject({ buyerNote: 'Call before 5 pm' });
    expect(withoutNote.customFields[0]).toMatchObject({ buyerNote: null });
  });
});
