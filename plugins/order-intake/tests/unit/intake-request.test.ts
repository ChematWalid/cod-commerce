import { publicOrderDraftSchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { intakeQuoteRequestOf } from '../../domain/intake-request';

const RED = [{ variantId: '31', quantity: 1 }];

describe('intakeQuoteRequestOf', () => {
  it('asks for the contents the buyer sent and for no accepted ones', () => {
    // Arrange
    const acceptedContents = [{ variantId: '90', contents: RED }];
    const draft = publicOrderDraftSchema.parse({
      quoteToken: 'qt1.payload.signature',
      stopdesk: false,
      deviceId: '0f9e8d7c-6b5a-4c3d-8e2f-1a0b9c8d7e6f',
      pageMs: 1,
      formMs: 1,
      overweightFeeShown: 0,
      orderClient: { name: 'Amina B.', phone: '0555123456', provinceCode: '16', townOns: '1601' },
      orderItems: [
        { variantId: '90', quantity: 1, contents: RED, acceptedContents },
        { variantId: '7', quantity: 2 },
      ],
      acceptedContents,
    });

    // Act
    const request = intakeQuoteRequestOf(draft);

    // Assert
    expect(request).toEqual({
      channel: 'storefront',
      lines: [
        { variantId: '90', quantity: 1, contents: RED },
        { variantId: '7', quantity: 2 },
      ],
      destination: { provinceCode: '16', townOns: '1601', stopdesk: false },
      phone: '+213555123456',
      codes: [],
      addons: [],
    });
  });
});
