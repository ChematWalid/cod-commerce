import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { IntakeTransaction, type Placement } from '../../application/intake-transaction';
import type { NewCodOrder } from '../../domain/cod-order-record';
import type { OrderBuildRequest, QuotedLine } from '../../domain/order-build';
import type { NewCodOrderItemComponent } from '../../domain/order-goods';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';
import { A_CONTEXT, recordingGoods, recordingTransactionPorts } from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const ADDON = { offerId: '63', parentVariantId: '7' };
const TOKEN = aVerifiedToken({
  total: 4_900,
  addons: [{ variantId: '9', quantity: 1, unitPrice: 900, offerIds: ['63'], addon: ADDON }],
});

/** What the transaction handed the order writer and the read model. */
interface Written {
  lines?: readonly QuotedLine[];
  build?: OrderBuildRequest;
  readonly components: NewCodOrderItemComponent[];
  record?: NewCodOrder;
}

/** Places `placement` over the recording ports, keeping the build request and the read-model insert. */
async function placeRecording(placement: Placement, defaultCarrier: string | null = null): Promise<Written> {
  const written: Written = { components: [] };
  const ports = {
    ...recordingTransactionPorts([]),
    carriers: { defaultOf: () => Promise.resolve(defaultCarrier) },
    goods: recordingGoods([], written.components),
  };
  const writer = {
    ...ports.writer,
    openOrder: (_ctx: unknown, lines: readonly QuotedLine[]) => {
      written.lines = lines;
      return Promise.resolve('21');
    },
    arrangeOrder: (_ctx: unknown, _orderId: string, request: OrderBuildRequest) => {
      written.build = request;
      return Promise.resolve({
        orderId: '21',
        totalWithTax: request.total,
        productIds: { '7': '71' },
        productNames: [],
      });
    },
  };
  const orders = {
    ...ports.orders,
    insertOrder: (_ctx: unknown, order: NewCodOrder) => {
      written.record = order;
      return Promise.resolve('5100000000000000001');
    },
  };
  await new IntakeTransaction({ ...ports, writer, orders }).place(A_CONTEXT, placement);
  return written;
}

const aPlacement = (overrides: Partial<Placement> = {}): Placement => ({
  scope: SCOPE,
  quoteHash: 'a'.repeat(64),
  token: TOKEN,
  draft: aDraft(),
  channel: 'storefront',
  signals: [],
  pricedWith: { orderCount: 0, uses: new Map() },
  receivedAt: new Date('2026-11-28T12:00:00Z'),
  ...overrides,
});

describe('what the intake transaction writes of the draft and the token (#352, #353)', () => {
  it('hands the draft note to the order writer and the read model alike', async () => {
    // Arrange
    const orderClient = { ...aDraft().orderClient, note: 'Leave it with the neighbour' };

    // Act
    const written = await placeRecording(aPlacement({ draft: aDraft({ orderClient }) }));

    // Assert
    expect(written.build?.note).toBe('Leave it with the neighbour');
    expect(written.record?.order.buyerNote).toBe('Leave it with the neighbour');
  });

  it('builds the add-on line with its identity and records it as an add-on row', async () => {
    // Act
    const written = await placeRecording(aPlacement());

    // Assert
    expect(written.build?.note).toBeUndefined();
    expect(written.lines?.[1]).toMatchObject({ variantId: '9', unitPrice: 900, addon: ADDON });
    expect(written.record?.items[1]).toMatchObject({ kind: 'addon', addonOfferId: '63', parentVariantId: '7' });
    expect(written.record?.items[0]).toMatchObject({ kind: 'cart', productId: '71' });
  });
});

describe('the products of a pack in a placed order (D6705)', () => {
  it('are recorded under the line each belongs to, one Vendure line for both contents', async () => {
    // Arrange
    const pack = { variantId: '90', quantity: 2, unitPrice: 2_400, originalPrice: 2_400, offerIds: [] };
    const orderItems = ['31', '32'].map((variantId) => ({
      variantId: '90',
      quantity: 1,
      contents: [{ variantId, quantity: 1 }],
    }));

    // Act
    const written = await placeRecording(
      aPlacement({ token: aVerifiedToken({ total: 5_300, lines: [pack] }), draft: aDraft({ orderItems }) }),
    );

    // Assert
    expect(written.lines).toEqual([pack]);
    expect(written.record?.order.itemCount).toBe(2);
    const items = written.record?.items.map(({ id, quantity, totalPrice }) => [id, quantity, totalPrice]);
    expect(items).toEqual([
      ['1', 1, 2_400],
      ['2', 1, 2_400],
    ]);
    expect(written.components.map((row) => [row.itemId, row.variantId, row.shareTotal])).toEqual([
      ['1', '31', 2_400],
      ['2', '32', 2_400],
    ]);
  });
});

describe('the carrier a placed order starts with (P5.S1)', () => {
  it.each([['77'], [null]])("records the store's default carrier (%s)", async (carrier) => {
    // Act
    const written = await placeRecording(aPlacement(), carrier);

    // Assert
    expect(written.record?.order.carrierAccountId).toBe(carrier);
  });

  it("records the placement's own carrier instead of the default", async () => {
    // Act
    const written = await placeRecording(aPlacement({ carrierAccountId: '55' }), '77');

    // Assert
    expect(written.record?.order.carrierAccountId).toBe('55');
  });
});
