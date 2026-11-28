import { describe, expect, it } from 'vitest';
import {
  abandonedCheckoutBodySchema,
  liveBeaconBodySchema,
  publicOrderDraftSchema,
  visitorTrackBodySchema,
} from '../../src/intake';
import { storefrontCartQuoteBodySchema } from '../../src/storefront/checkout';

/*
 * Every free-text field of a public intake body refuses NUL, other controls, bidi overrides and lone surrogates:
 * Postgres `text`/`jsonb` reject NUL (a 500 and a lost order or hold), and the merchant sees these strings as sent.
 */

const DEVICE_ID = '3f1c2a4e-8b7d-4c6e-9f00-1a2b3c4d5e6f';
const NUL = '\u0000';
const RLO = '‮';
const LONE_SURROGATE = '\uD800';
const UNSAFE_CHARACTERS = [NUL, RLO, LONE_SURROGATE, '\u0085'] as const;
const ATTRIBUTION_FIELDS = [
  'utmSource',
  'utmMedium',
  'utmCampaign',
  'utmContent',
  'utmTerm',
  'referrer',
  'adId',
] as const;

function draftInput(): Record<string, unknown> {
  return {
    quoteToken: 'qt1.payload.signature',
    stopdesk: false,
    deviceId: DEVICE_ID,
    pageMs: 42_000,
    formMs: 18_000,
    overweightFeeShown: 0,
    orderClient: { name: 'Amina B.', phone: '0551234567', provinceCode: '16', townOns: '1601' },
    orderItems: [{ variantId: '12', quantity: 2 }],
  };
}

function draftWithClient(field: string, value: string): Record<string, unknown> {
  const input = draftInput();
  return { ...input, orderClient: { ...(input['orderClient'] as Record<string, unknown>), [field]: value } };
}

describe('intake safe text', () => {
  it.each(['name', 'address', 'note'])('draft refuses NUL, C1 and lone surrogates in orderClient.%s', (field) => {
    // Arrange
    const refused = [NUL, LONE_SURROGATE, '\u0085'];
    const drafts = refused.map((character) => draftWithClient(field, `A${character}b`));
    // Act
    const parsed = drafts.map((draft) => publicOrderDraftSchema.safeParse(draft).success);
    // Assert
    expect(parsed).toEqual(refused.map(() => false));
  });

  it.each(['name', 'address', 'note'])(
    'draft strips bidi controls and tabs from orderClient.%s instead of losing the order',
    (field) => {
      // Arrange: Android's BidiFormatter wraps copied text in FSI ... PDI; editors leave RLO or RLE ... PDF.
      const draft = draftWithClient(field, `\u2068أمينة\u2069\t${RLO}ب\u202Bـ\u202C`);
      // Act
      const parsed = publicOrderDraftSchema.parse(draft);
      // Assert
      expect((parsed.orderClient as Record<string, unknown>)[field]).toBe('أمينة بـ');
    },
  );

  it('draft refuses a name that is only bidi controls', () => {
    // Arrange
    const draft = draftWithClient('name', '\u2068\u2069');
    // Act
    const parsed = publicOrderDraftSchema.safeParse(draft);
    // Assert
    expect(parsed.success).toBe(false);
  });

  it.each(ATTRIBUTION_FIELDS)('draft strips unsafe characters from attribution.%s and still parses', (field) => {
    // Arrange
    const drafts = UNSAFE_CHARACTERS.map((character) => ({
      ...draftInput(),
      attribution: { [field]: `${character}ev${character}il` },
    }));
    // Act
    const parsed = drafts.map((draft) => publicOrderDraftSchema.parse(draft).attribution?.[field]);
    // Assert
    expect(parsed).toEqual(UNSAFE_CHARACTERS.map(() => 'evil'));
  });

  it('draft keeps an Arabic campaign name pasted inside RLE and PDF, without the embedding', () => {
    // Arrange
    const draft = { ...draftInput(), attribution: { utmCampaign: '\u202Bتخفيضات\u202C' } };
    // Act
    const parsed = publicOrderDraftSchema.parse(draft);
    // Assert
    expect(parsed.attribution).toEqual({ utmCampaign: 'تخفيضات' });
  });

  it.each(['orderClient.townOns', 'abandoned orderClient.townOns'])(
    '%s refuses a NUL and a non-digit code',
    (where) => {
      // Arrange
      const values = [`16${NUL}`, '16a', '16-01', `${RLO}1601`];
      const abandoned = (townOns: string): Record<string, unknown> => ({
        deviceId: DEVICE_ID,
        stopdesk: true,
        orderClient: { name: 'Amina B.', phone: '0555123456', provinceCode: '16', townOns },
        orderItems: [{ variantId: '12', quantity: 1 }],
      });
      // Act
      const parsed = values.map((townOns) =>
        where.startsWith('abandoned')
          ? abandonedCheckoutBodySchema.safeParse(abandoned(townOns)).success
          : publicOrderDraftSchema.safeParse(draftWithClient('townOns', townOns)).success,
      );
      // Assert
      expect(parsed).toEqual(values.map(() => false));
    },
  );

  it('cart quote refuses a NUL in the commune code, so no token is signed for it', () => {
    // Arrange
    const body = {
      lines: [{ variantId: '12', quantity: 1 }],
      destination: { provinceCode: '16', townOns: `16${NUL}`, stopdesk: false },
    };
    // Act / Assert
    expect(storefrontCartQuoteBodySchema.safeParse(body).success).toBe(false);
  });

  it('draft refuses a turnstile token outside the token alphabet', () => {
    // Arrange
    const tokens = [`a${NUL}`, `a${RLO}`, 'a b', `a${LONE_SURROGATE}`];
    // Act
    const parsed = tokens.map(
      (turnstileToken) => publicOrderDraftSchema.safeParse({ ...draftInput(), turnstileToken }).success,
    );
    // Assert
    expect(parsed).toEqual(tokens.map(() => false));
  });

  it('draft accepts a token of the Cloudflare alphabet and reads a blank one as missing', () => {
    // Act
    const token = publicOrderDraftSchema.parse({ ...draftInput(), turnstileToken: '0.Ab-c_D.e1' }).turnstileToken;
    const blank = publicOrderDraftSchema.parse({ ...draftInput(), turnstileToken: '' }).turnstileToken;
    // Assert
    expect(token).toBe('0.Ab-c_D.e1');
    expect(blank).toBeUndefined();
  });

  it('draft refuses an unsafe character in fbp', () => {
    // Arrange
    const drafts = UNSAFE_CHARACTERS.map((character) => ({ ...draftInput(), fbp: `fb.1.${character}` }));
    // Act
    const parsed = drafts.map((draft) => publicOrderDraftSchema.safeParse(draft).success);
    // Assert
    expect(parsed).toEqual(UNSAFE_CHARACTERS.map(() => false));
  });

  it('draft keeps line breaks in address and note but not in name', () => {
    // Arrange
    const multiLine = 'Cité 20 août\nBloc B';
    // Act
    const address = publicOrderDraftSchema.safeParse(draftWithClient('address', multiLine));
    const note = publicOrderDraftSchema.safeParse(draftWithClient('note', multiLine));
    const name = publicOrderDraftSchema.safeParse(draftWithClient('name', multiLine));
    // Assert
    expect(address.success).toBe(true);
    expect(note.success).toBe(true);
    expect(name.success).toBe(false);
  });

  it('draft keeps the Arabic direction marks a name needs', () => {
    expect(publicOrderDraftSchema.safeParse(draftWithClient('name', 'أمينة‏ B.')).success).toBe(true);
  });

  it('abandoned body refuses a NUL in the name', () => {
    // Arrange
    const body = {
      deviceId: DEVICE_ID,
      stopdesk: true,
      orderClient: { name: `A${NUL}`, phone: '0555123456', provinceCode: '16', townOns: '1601' },
      orderItems: [{ variantId: '12', quantity: 1 }],
    };
    // Act / Assert
    expect(abandonedCheckoutBodySchema.safeParse(body).success).toBe(false);
  });

  it.each(UNSAFE_CHARACTERS)('visitor and beacon paths refuse %j', (character) => {
    // Arrange
    const path = `/${character}x`;
    // Act
    const visitor = visitorTrackBodySchema.safeParse({ deviceId: DEVICE_ID, path });
    const beacon = liveBeaconBodySchema.safeParse({ deviceId: DEVICE_ID, path });
    // Assert
    expect(visitor.success).toBe(false);
    expect(beacon.success).toBe(false);
  });

  it('visitor body keeps the page view and strips a bidi override from the top-level referrer', () => {
    // Act
    const parsed = visitorTrackBodySchema.parse({ deviceId: DEVICE_ID, path: '/', referrer: `${RLO}x` });
    // Assert
    expect(parsed.referrer).toBe('x');
  });
});
