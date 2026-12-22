import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { IntakeTransaction, type Placement } from '../../application/intake-transaction';
import type { NewCodOrder } from '../../domain/cod-order-record';
import type { OrderBuildRequest } from '../../domain/order-build';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';
import { A_CONTEXT, recordingTransactionPorts } from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const ADDON = { offerId: '63', parentVariantId: '7' };
const TOKEN = aVerifiedToken({
  total: 4_900,
  addons: [{ variantId: '9', quantity: 1, unitPrice: 900, offerIds: ['63'], addon: ADDON }],
});

/** What the transaction handed the order writer and the read model. */
interface Written {
  build?: OrderBuildRequest;
  record?: NewCodOrder;
}

/** Places `placement` over the recording ports, keeping the build request and the read-model insert. */
async function placeRecording(placement: Placement, defaultCarrier: string | null = null): Promise<Written> {
  const written: Written = {};
  const ports = {
    ...recordingTransactionPorts([]),
    carriers: { defaultOf: () => Promise.resolve(defaultCarrier) },
  };
  const writer = {
    ...ports.writer,
    buildOrder: (_ctx: unknown, request: OrderBuildRequest) => {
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
    expect(written.build?.lines[1]).toMatchObject({ variantId: '9', unitPrice: 900, addon: ADDON });
    expect(written.record?.items[1]).toMatchObject({ kind: 'addon', addonOfferId: '63', parentVariantId: '7' });
    expect(written.record?.items[0]).toMatchObject({ kind: 'cart', productId: '71' });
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
