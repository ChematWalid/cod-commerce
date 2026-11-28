import { describe, expect, it } from 'vitest';
import {
  abandonedCheckoutBodySchema,
  liveBeaconBodySchema,
  publicOrderDraftSchema,
  visitorTrackBodySchema,
} from '../../src/intake';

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
  it.each(['name', 'address', 'note'])('draft refuses an unsafe character in orderClient.%s', (field) => {
    // Arrange
    const drafts = UNSAFE_CHARACTERS.map((character) => draftWithClient(field, `A${character}b`));
    // Act
    const parsed = drafts.map((draft) => publicOrderDraftSchema.safeParse(draft).success);
    // Assert
    expect(parsed).toEqual(UNSAFE_CHARACTERS.map(() => false));
  });

  it.each(ATTRIBUTION_FIELDS)('draft refuses an unsafe character in attribution.%s', (field) => {
    // Arrange
    const drafts = UNSAFE_CHARACTERS.map((character) => ({
      ...draftInput(),
      attribution: { [field]: `${character}evil` },
    }));
    // Act
    const parsed = drafts.map((draft) => publicOrderDraftSchema.safeParse(draft).success);
    // Assert
    expect(parsed).toEqual(UNSAFE_CHARACTERS.map(() => false));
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

  it('visitor body refuses a bidi override in the top-level referrer', () => {
    expect(visitorTrackBodySchema.safeParse({ deviceId: DEVICE_ID, path: '/', referrer: `${RLO}x` }).success).toBe(
      false,
    );
  });
});
