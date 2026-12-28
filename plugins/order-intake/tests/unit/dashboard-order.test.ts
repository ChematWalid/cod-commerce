import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { newCodOrderOf } from '../../domain/cod-order-record';
import { type DashboardOrder, dashboardDraftOf, dashboardQuoteRequestOf } from '../../domain/dashboard-order';
import { aVerifiedToken } from '../support/intake-fixtures';

const ORDER: DashboardOrder = {
  client: {
    name: 'Amina B.',
    phone: '+213555123456',
    wilayaCode: '16',
    communeOns: '1601',
    address: null,
    deliveryType: 'stopdesk',
    note: 'Call after 5pm',
  },
  lines: [
    { variantId: '7', quantity: 2, contents: null },
    { variantId: '9', quantity: 1, contents: null },
  ],
};
const RED = [{ variantId: '31', quantity: 1 }];

describe('a merchant order (D4110)', () => {
  it('is quoted on the dashboard channel with the buyer, the stop desk and no codes or add-ons', () => {
    // Act
    const request = dashboardQuoteRequestOf(ORDER);

    // Assert
    expect(request).toEqual({
      channel: 'dashboard',
      lines: [
        { variantId: '7', quantity: 2 },
        { variantId: '9', quantity: 1 },
      ],
      destination: { provinceCode: '16', townOns: '1601', stopdesk: true },
      phone: '+213555123456',
      codes: [],
      addons: [],
    });
  });

  it('is quoted with what is in its packs', () => {
    // Act
    const request = dashboardQuoteRequestOf({ ...ORDER, lines: [{ variantId: '90', quantity: 2, contents: RED }] });

    // Assert
    expect(request.lines).toEqual([{ variantId: '90', quantity: 2, contents: RED }]);
  });

  it('records no device, timings or attribution, the quoted overweight fee, and the dashboard source', () => {
    // Arrange
    const draft = dashboardDraftOf(ORDER, 150);

    // Act
    const { order } = newCodOrderOf({
      scope: { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') },
      orderId: '21',
      orderNumber: '#00000002',
      quoteHash: null,
      token: aVerifiedToken(),
      lines: { cart: [], addons: [] },
      draft,
      channel: 'dashboard',
      signals: [],
      buyerOrdersBefore: 1,
      receivedAt: new Date('2026-12-04T10:00:00Z'),
      productIds: {},
      productNames: [],
      carrierAccountId: null,
    });

    // Assert
    expect(draft.orderItems).toEqual(ORDER.lines.map(({ variantId, quantity }) => ({ variantId, quantity })));
    expect(draft.orderClient).toEqual({
      name: 'Amina B.',
      phone: '+213555123456',
      provinceCode: '16',
      townOns: '1601',
      note: 'Call after 5pm',
    });
    expect(order).toMatchObject({
      source: 'dashboard',
      channel: 'dashboard',
      quoteHash: null,
      deviceId: null,
      pageMs: null,
      formMs: null,
      attribution: null,
      fbp: null,
      address: null,
      deliveryType: 'stopdesk',
      overweightFeeShown: 150,
      total: aVerifiedToken().total,
    });
  });
});
